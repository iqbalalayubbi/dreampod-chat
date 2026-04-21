"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import styles from "./page.module.css";
import { fetchMessages, sendMessage, getChatApiMode, type ChatMessage as Msg } from "@/lib/chat-api-client";
import { createRealtimeClient, chatRoomChannel } from "@/lib/realtime-client";
import { EVENTS } from "@/lib/realtime-events";

type CustomerSession = {
  orderId: string;
  roomId: string;
  customerId: string;
  frontdeskId: string;
  status: string;
};

function appendUnique(prev: Msg[], next: Msg) {
  if (prev.some((m) => m.id === next.id)) return prev;
  return [...prev, next];
}

function formatTime(value: string) {
  return new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(value));
}

function formatDateChip(value: string) {
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
    .format(new Date(value))
    .toUpperCase();
}

export default function CustomerPage() {
  const [orderId, setOrderId] = useState("");
  const [roomId, setRoomId] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [text, setText] = useState("");
  const [messages, setMessages] = useState<Msg[]>([]);
  const [creatingSession, setCreatingSession] = useState(false);
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  const channelName = useMemo(
    () => (orderId ? chatRoomChannel(orderId, roomId) : ""),
    [orderId, roomId],
  );

  const createSession = useCallback(async () => {
    setCreatingSession(true);
    try {
      const res = await fetch("/api/chat/customer-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ frontdeskId: "FD-1" }),
      });
      const payload = await res.json().catch(() => null);
      const session = payload?.data as CustomerSession | undefined;
      if (res.ok && session) {
        setOrderId(session.orderId);
        setRoomId(session.roomId);
        setCustomerId(session.customerId);
        setMessages([]);
      }
    } finally {
      setCreatingSession(false);
    }
  }, []);

  useEffect(() => {
    createSession();
  }, [createSession]);

  useEffect(() => {
    if (!orderId) return;
    fetchMessages(roomId, orderId)
      .then((msgs) => setMessages(msgs))
      .catch((err) => console.error("Failed to fetch messages:", err));
  }, [orderId, roomId]);

  useEffect(() => {
    if (!channelName || !customerId) return;

    const pusher = createRealtimeClient({ userId: customerId, role: "customer" });
    const messageEvent =
      getChatApiMode() === "go" ? EVENTS.MESSAGE_CREATED : EVENTS.MESSAGE_SENT;

    const ch = pusher.subscribe(channelName);
    ch.bind(messageEvent, (data: Msg) => {
      setMessages((prev) => appendUnique(prev, data));
    });

    return () => {
      ch.unbind_all();
      pusher.unsubscribe(channelName);
      pusher.disconnect();
    };
  }, [channelName, customerId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  async function send() {
    if (!text.trim() || !orderId || !customerId || sending) return;
    setSending(true);
    try {
      const msg = await sendMessage({
        roomId,
        orderId,
        senderType: "customer",
        senderId: customerId,
        text,
      });
      setMessages((prev) => appendUnique(prev, msg));
      setText("");
    } catch (err) {
      console.error("Failed to send message:", err);
    } finally {
      setSending(false);
    }
  }

  return (
    <main className={styles.shell}>
      <section className={styles.chatCard}>
        <header className={styles.chatHeader}>
          <div className={styles.headerIdentity}>
            <div className={styles.avatar}>dp</div>
            <div>
              <h1>Dreampod Support</h1>
              <p>
                <span className={styles.dot} />
                Sangat Responsif
              </p>
            </div>
          </div>
          <button
            className={styles.sessionButton}
            onClick={createSession}
            disabled={creatingSession}
          >
            {creatingSession ? "Membuat..." : "Session Baru"}
          </button>
        </header>

        <div className={styles.sessionCard}>
          <div className={styles.sessionLabel}>Sedang Ditanyakan</div>
          <div className={styles.sessionTitle}>
            Customer {customerId || "-"} - {orderId || "-"}
          </div>
          <div className={styles.sessionMeta}>
            Room {roomId || "-"} - Frontdesk FD-1
          </div>
        </div>

        <div className={styles.messagesArea}>
          {messages.length > 0 ? (
            <div className={styles.dateChip}>
              {formatDateChip(messages[messages.length - 1].createdAt)}
            </div>
          ) : (
            <div className={styles.emptyState}>
              Mulai percakapan dengan frontdesk.
            </div>
          )}

          {messages.map((m) => {
            const mine = m.senderType === "customer";
            return (
              <div
                key={m.id}
                className={`${styles.bubbleRow} ${mine ? styles.mine : styles.other}`}
              >
                <div
                  className={`${styles.bubble} ${mine ? styles.bubbleMine : styles.bubbleOther}`}
                >
                  <p>{m.text}</p>
                  <time>{formatTime(m.createdAt)}</time>
                </div>
              </div>
            );
          })}
          <div ref={endRef} />
        </div>

        <footer className={styles.composer}>
          <button className={styles.iconButton} aria-label="Lampirkan">
            +
          </button>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Tulis keluhan atau pertanyaan..."
            onKeyDown={(e) => {
              if (e.key === "Enter") send();
            }}
          />
          <button
            className={styles.sendButton}
            onClick={send}
            disabled={sending}
          >
            {">"}
          </button>
        </footer>
      </section>
    </main>
  );
}
