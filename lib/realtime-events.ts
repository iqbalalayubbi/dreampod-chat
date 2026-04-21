/**
 * Realtime event handling utilities.
 *
 * Provides:
 *  - EVENTS: typed event name constants (Go + legacy local names)
 *  - buildDedupeKey: generates a unique key to identify an event occurrence
 *  - EventDedupeSet: memory-bounded set for tracking seen events
 *  - bindReconnect: binds a refetch callback to the Pusher reconnect lifecycle
 */

import type Pusher from "pusher-js";

// ---------------------------------------------------------------------------
// Event name constants
// ---------------------------------------------------------------------------

export const EVENTS = {
  // Go backend events
  MESSAGE_CREATED: "chat.message.created",
  ROOM_UPDATED: "chat.room.updated",
  MESSAGE_READ: "chat.message.read",
  UNREAD_UPDATED: "chat.unread.updated",
  TYPING_START: "chat.typing.start",
  TYPING_STOP: "chat.typing.stop",
  PRESENCE_CHANGED: "chat.presence.changed",

  // Legacy local/mock events (used in "local" mode)
  MESSAGE_SENT: "message.sent",
  ORDER_CREATED: "order.created",
  ORDER_MESSAGE: "order.message",
} as const;

export type EventName = (typeof EVENTS)[keyof typeof EVENTS];

// ---------------------------------------------------------------------------
// Dedupe key strategy: "eventName:messageId:occurredAt"
// ---------------------------------------------------------------------------

/**
 * Build a deduplication key for an incoming event.
 *
 * The triple (eventName, messageId, occurredAt) is practically unique across
 * all event occurrences, so we can use it to avoid double-processing the same
 * message when both the HTTP response and the realtime push deliver the same
 * payload (optimistic + echo scenario).
 */
export function buildDedupeKey(
  eventName: string,
  messageId: string,
  occurredAt: string,
): string {
  return `${eventName}:${messageId}:${occurredAt}`;
}

// ---------------------------------------------------------------------------
// EventDedupeSet – memory-bounded duplicate tracker
// ---------------------------------------------------------------------------

/**
 * A memory-bounded set that tracks seen dedupe keys.
 *
 * When the set reaches `maxSize` entries, the oldest 20 % are evicted to
 * keep memory usage stable in long-lived sessions.
 */
export class EventDedupeSet {
  private seen = new Set<string>();
  private readonly maxSize: number;

  constructor(maxSize = 500) {
    this.maxSize = maxSize;
  }

  has(key: string): boolean {
    return this.seen.has(key);
  }

  add(key: string): void {
    if (this.seen.size >= this.maxSize) {
      // Evict the oldest ~20 % of entries.
      // JavaScript Sets iterate in insertion order (ES2015+), so the first
      // values yielded by the iterator are the oldest entries.
      const evictCount = Math.ceil(this.maxSize * 0.2);
      const iter = this.seen.values();
      for (let i = 0; i < evictCount; i++) {
        const next = iter.next();
        if (next.done) break;
        this.seen.delete(next.value);
      }
    }
    this.seen.add(key);
  }

  /**
   * Returns true and records the key if it has NOT been seen before.
   * Returns false (and does NOT record) if the key was already seen.
   */
  checkAndAdd(key: string): boolean {
    if (this.has(key)) return false;
    this.add(key);
    return true;
  }
}

// ---------------------------------------------------------------------------
// Reconnect handler
// ---------------------------------------------------------------------------

export type RefetchCallback = () => void;

/**
 * Bind `onReconnect` to the Pusher `connected` event so that a soft refetch
 * is triggered after each reconnection. Returns an unbind function.
 *
 * Note: Pusher fires `connected` on the initial connect as well; callers that
 * want to skip the first connect should track a flag themselves.
 *
 * @example
 * const unbind = bindReconnect(pusher, () => { refetchMessages(); });
 * // later:
 * unbind();
 */
export function bindReconnect(
  pusher: Pusher,
  onReconnect: RefetchCallback,
): () => void {
  pusher.connection.bind("connected", onReconnect);
  return () => {
    pusher.connection.unbind("connected", onReconnect);
  };
}
