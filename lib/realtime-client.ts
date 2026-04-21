/**
 * Realtime (Pusher/Soketi) client factory.
 *
 * Creates a Pusher instance with mode-aware channel auth and channel name
 * helpers. Controlled by NEXT_PUBLIC_CHAT_API_MODE:
 *
 *   local → auth via /api/chat/auth, channel names: private-order-{id}
 *   go    → auth via {NEXT_PUBLIC_API_BASE_URL}/chats/realtime/auth,
 *           channel names: private-chat.room.{id}, private-chat.pod.{id}
 */

import Pusher from "pusher-js";
import { getChatApiMode } from "./chat-api-client";

// ---------------------------------------------------------------------------
// Auth token helper (same source as chat-api-client)
// ---------------------------------------------------------------------------

function getBearerToken(): string | null {
  if (typeof window === "undefined") return null;
  return (
    localStorage.getItem("auth_token") ??
    sessionStorage.getItem("auth_token") ??
    null
  );
}

// ---------------------------------------------------------------------------
// Auth endpoint
// ---------------------------------------------------------------------------

function getAuthEndpoint(): string {
  if (getChatApiMode() === "go") {
    const base = process.env.NEXT_PUBLIC_API_BASE_URL ?? "";
    return `${base}/chats/realtime/auth`;
  }
  return "/api/chat/auth";
}

// ---------------------------------------------------------------------------
// Client factory
// ---------------------------------------------------------------------------

export type RealtimeClientOptions = {
  /** User identifier passed as `user_id` in channel auth params. */
  userId: string;
  /** Role passed as `role` in channel auth params. */
  role: "customer" | "frontdesk";
  /** Extra params merged into channelAuthorization.params. */
  extraParams?: Record<string, string>;
};

/**
 * Create a configured Pusher instance.
 *
 * In go mode the auth endpoint includes an Authorization header with the
 * bearer token from existing auth storage. In local mode no token is needed.
 */
export function createRealtimeClient(options: RealtimeClientOptions): Pusher {
  const token = getBearerToken();
  const authHeaders: Record<string, string> = token
    ? { Authorization: `Bearer ${token}` }
    : {};

  return new Pusher(process.env.NEXT_PUBLIC_PUSHER_KEY!, {
    wsHost: process.env.NEXT_PUBLIC_PUSHER_HOST,
    wsPort: Number(process.env.NEXT_PUBLIC_PUSHER_PORT || 80),
    wssPort: Number(process.env.NEXT_PUBLIC_PUSHER_PORT || 443),
    forceTLS: (process.env.NEXT_PUBLIC_PUSHER_SCHEME || "https") === "https",
    enabledTransports: ["ws", "wss"],
    cluster: "",
    channelAuthorization: {
      endpoint: getAuthEndpoint(),
      transport: "ajax",
      headers: authHeaders,
      params: {
        user_id: options.userId,
        role: options.role,
        ...options.extraParams,
      },
    },
  });
}

// ---------------------------------------------------------------------------
// Mode-aware channel name helpers
// ---------------------------------------------------------------------------

/**
 * Room-level private channel for a single chat room.
 *
 *   local → private-order-{orderId}
 *   go    → private-chat.room.{roomId}
 *
 * Pass both orderId (local identifier) and roomId (Go identifier) so the
 * caller does not need to know the current mode.
 */
export function chatRoomChannel(orderId: string, roomId: string): string {
  if (getChatApiMode() === "go") {
    return `private-chat.room.${roomId}`;
  }
  return `private-order-${orderId}`;
}

/**
 * Pod-level private channel for an entire pod / frontdesk inbox.
 *
 *   local → private-frontdesk-{frontdeskId}
 *   go    → private-chat.pod.{podId}
 *
 * In the local simulation podId == frontdeskId.
 */
export function chatPodChannel(frontdeskId: string): string {
  if (getChatApiMode() === "go") {
    return `private-chat.pod.${frontdeskId}`;
  }
  return `private-frontdesk-${frontdeskId}`;
}

/**
 * Presence channel for a room (Go mode only).
 * presence-chat.room.{roomId}
 */
export function presenceChatRoomChannel(roomId: string): string {
  return `presence-chat.room.${roomId}`;
}

/**
 * Presence channel for a pod (Go mode only).
 * presence-chat.pod.{podId}
 */
export function presenceChatPodChannel(podId: string): string {
  return `presence-chat.pod.${podId}`;
}
