"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import styles from "./page.module.css";
import { fetchMessages, sendMessage, getChatApiMode, type ChatMessage as Msg } from "@/lib/chat-api-client";
import { createRealtimeClient, chatPodChannel } from "@/lib/realtime-client";
import { EVENTS } from "@/lib/realtime-events";

type Order = {
  orderId: string;
  roomId: string;
  customerId: string;
  frontdeskId: string;
  status: string;
};

type OrderCreatedEvent = {
  order: Order;
};

type OrderMessageEvent = {
  order: Order;
  message: Msg;
};

function appendUnique(prev: Msg[], next: Msg) {
  if (prev.some((m) => m.id === next.id)) return prev;
  return [...prev, next];
}

function upsertOrder(prev: Order[], next: Order) {
  const rest = prev.filter((o) => o.orderId !== next.orderId);
  return [next, ...rest];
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

export default function FrontdeskPage() {
  const [frontdeskId, setFrontdeskId] = useState("FD-1");
  const [orders, setOrders] = useState<Order[]>([]);
  const [activeOrderId, setActiveOrderId] = useState("");
  const [text, setText] = useState("");
  const [messages, setMessages] = useState<Record<string, Msg[]>>({});
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let alive = true;
    setOrders([]);
    setMessages({});
    setActiveOrderId("");

    fetch(`/api/chat/orders?frontdeskId=${frontdeskId}`)
      .then((r) => r.json())
      .then((r) => {
        if (!alive) return;
        const nextOrders: Order[] = r.data || [];
        setOrders(nextOrders);
        setActiveOrderId((current) => current || nextOrders[0]?.orderId || "");
      });

    return () => {
      alive = false;
    };
  }, [frontdeskId]);

  useEffect(() => {
    const pusher = createRealtimeClient({ userId: frontdeskId, role: "frontdesk" });
    const inboxChannel = chatPodChannel(frontdeskId);
    const ch = pusher.subscribe(inboxChannel);

    ch.bind(EVENTS.ORDER_CREATED, (event: OrderCreatedEvent) => {
      if (!event?.order) return;
      setOrders((prev) => upsertOrder(prev, event.order));
      setActiveOrderId((current) => current || event.order.orderId);
    });

    ch.bind(EVENTS.ORDER_MESSAGE, (event: OrderMessageEvent) => {
      if (!event?.order || !event?.message) return;

      setOrders((prev) => upsertOrder(prev, event.order));
      setMessages((prev) => ({
        ...prev,
        [event.order.orderId]: appendUnique(
          prev[event.order.orderId] || [],
          event.message,
        ),
      }));
      setActiveOrderId((current) => current || event.order.orderId);
    });

    // In go mode also bind the generic chat.message.created event
    if (getChatApiMode() === "go") {
      ch.bind(EVENTS.MESSAGE_CREATED, (msg: Msg) => {
        if (!msg?.id) return;
        setMessages((prev) => ({
          ...prev,
          [msg.orderId]: appendUnique(prev[msg.orderId] || [], msg),
        }));
      });
    }

    return () => {
      ch.unbind_all();
      pusher.unsubscribe(inboxChannel);
      pusher.disconnect();
    };
  }, [frontdeskId]);

  useEffect(() => {
    if (!activeOrderId) return;
    const activeOrder = orders.find((o) => o.orderId === activeOrderId);
    fetchMessages(activeOrder?.roomId ?? "", activeOrderId)
      .then((msgs) => {
        setMessages((prev) => ({ ...prev, [activeOrderId]: msgs }));
      })
      .catch((err) => console.error("Failed to fetch messages:", err));
  }, [activeOrderId, orders]);

  const activeOrder = useMemo(
    () => orders.find((o) => o.orderId === activeOrderId),
    [orders, activeOrderId],
  );
  const activeMessages = messages[activeOrderId] || [];

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [activeMessages]);

  async function send() {
    if (!text.trim() || !activeOrderId || !activeOrder || sending) return;
    setSending(true);
    try {
      const msg = await sendMessage({
        roomId: activeOrder.roomId,
        orderId: activeOrderId,
        senderType: "frontdesk",
        senderId: frontdeskId,
        text,
      });
      setMessages((prev) => ({
        ...prev,
        [msg.orderId]: appendUnique(prev[msg.orderId] || [], msg),
      }));
      setText("");
    } catch (err) {
      console.error("Failed to send message:", err);
    } finally {
      setSending(false);
    }
  }

  return (
    <main className={styles.shell}>
      <section className={styles.layout}>
        <aside className={styles.sidebar}>
          <header className={styles.sidebarHeader}>
            <h1>Inbox Frontdesk</h1>
            <p>Customer aktif dan realtime chat room</p>
          </header>

          <label className={styles.idInput}>
            <span>Frontdesk ID</span>
            <input
              value={frontdeskId}
              onChange={(e) => setFrontdeskId(e.target.value)}
            />
          </label>

          <div className={styles.conversationList}>
            {orders.map((o) => {
              const last = (messages[o.orderId] || []).slice(-1)[0];
              const active = o.orderId === activeOrderId;
              return (
                <button
                  key={o.orderId}
                  className={`${styles.conversationItem} ${active ? styles.conversationItemActive : ""}`}
                  onClick={() => setActiveOrderId(o.orderId)}
                >
                  <div className={styles.conversationTop}>
                    <strong>{o.customerId}</strong>
                    <span>{last ? formatTime(last.createdAt) : "Now"}</span>
                  </div>
                  <div className={styles.conversationSub}>
                    {o.orderId} - {o.roomId}
                  </div>
                  <p>{last?.text || "Belum ada pesan. Klik untuk mulai chat."}</p>
                </button>
              );
            })}
          </div>
        </aside>

        <section className={styles.chatArea}>
          <header className={styles.chatHeader}>
            <div>
              <h2>{activeOrder ? activeOrder.customerId : "Pilih customer"}</h2>
              <p>
                {activeOrder
                  ? `${activeOrder.orderId} - ${activeOrder.roomId}`
                  : "Daftar chat customer ada di panel kiri"}
              </p>
            </div>
            {activeOrder ? <span className={styles.liveBadge}>Live</span> : null}
          </header>

          <div className={styles.messagesArea}>
            {activeMessages.length > 0 ? (
              <div className={styles.dateChip}>
                {formatDateChip(activeMessages[activeMessages.length - 1].createdAt)}
              </div>
            ) : (
              <div className={styles.emptyState}>
                {activeOrder
                  ? "Belum ada chat di room ini."
                  : "Pilih customer dari daftar untuk membuka percakapan."}
              </div>
            )}

            {activeMessages.map((m) => {
              const mine = m.senderType === "frontdesk";
              return (
                <div
                  key={m.id}
                  className={`${styles.bubbleRow} ${mine ? styles.mine : styles.other}`}
                >
                  <div className={`${styles.bubble} ${mine ? styles.bubbleMine : styles.bubbleOther}`}>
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
              placeholder="Ketik balasan untuk customer..."
              onKeyDown={(e) => {
                if (e.key === "Enter") send();
              }}
              disabled={!activeOrderId}
            />
            <button
              className={styles.sendButton}
              onClick={send}
              disabled={!activeOrderId || sending}
            >
              {">"}
            </button>
          </footer>
        </section>
      </section>
    </main>
  );
}
