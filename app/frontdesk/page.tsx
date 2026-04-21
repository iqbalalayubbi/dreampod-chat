"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Pusher from "pusher-js";
import styles from "./page.module.css";

type Order = {
  orderId: string;
  roomId: string;
  customerId: string;
  frontdeskId: string;
  status: string;
};

type Msg = {
  id: string;
  orderId: string;
  senderType: "customer" | "frontdesk";
  senderId: string;
  text: string;
  createdAt: string;
};

function appendUnique(prev: Msg[], next: Msg) {
  if (prev.some((m) => m.id === next.id)) return prev;
  return [...prev, next];
}

function areOrdersEqual(a: Order[], b: Order[]) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const left = a[i];
    const right = b[i];
    if (
      left.orderId !== right.orderId ||
      left.roomId !== right.roomId ||
      left.customerId !== right.customerId ||
      left.frontdeskId !== right.frontdeskId ||
      left.status !== right.status
    ) {
      return false;
    }
  }
  return true;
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

    const loadOrders = () => {
      fetch(`/api/chat/orders?frontdeskId=${frontdeskId}`)
        .then((r) => r.json())
        .then((r) => {
          if (!alive) return;

          const nextOrders: Order[] = r.data || [];
          setOrders((current) => {
            if (areOrdersEqual(current, nextOrders)) return current;
            return nextOrders;
          });
          setActiveOrderId((current) => {
            const hasActive = nextOrders.some((o) => o.orderId === current);
            return hasActive ? current : (nextOrders[0]?.orderId || "");
          });
        });
    };

    loadOrders();
    const timer = window.setInterval(loadOrders, 3000);

    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [frontdeskId]);

  useEffect(() => {
    const pusher = new Pusher(process.env.NEXT_PUBLIC_PUSHER_KEY!, {
      wsHost: process.env.NEXT_PUBLIC_PUSHER_HOST,
      wsPort: Number(process.env.NEXT_PUBLIC_PUSHER_PORT || 80),
      wssPort: Number(process.env.NEXT_PUBLIC_PUSHER_PORT || 443),
      forceTLS: (process.env.NEXT_PUBLIC_PUSHER_SCHEME || "https") === "https",
      enabledTransports: ["ws", "wss"],
      cluster: "",
      channelAuthorization: {
        endpoint: "/api/chat/auth",
        transport: "ajax",
        params: { user_id: frontdeskId, role: "frontdesk" },
      },
    });

    const channels = orders.map((o) => {
      const chName = `private-order-${o.orderId}`;
      const ch = pusher.subscribe(chName);
      ch.bind("message.sent", (msg: Msg) => {
        setMessages((prev) => ({
          ...prev,
          [msg.orderId]: appendUnique(prev[msg.orderId] || [], msg),
        }));
      });
      return { ch, chName };
    });

    return () => {
      channels.forEach(({ ch, chName }) => {
        ch.unbind_all();
        pusher.unsubscribe(chName);
      });
      pusher.disconnect();
    };
  }, [orders, frontdeskId]);

  useEffect(() => {
    if (!activeOrderId) return;
    fetch(`/api/chat/messages?orderId=${activeOrderId}`)
      .then((r) => r.json())
      .then((r) => {
        setMessages((prev) => ({ ...prev, [activeOrderId]: r.data || [] }));
      });
  }, [activeOrderId]);

  const activeOrder = useMemo(
    () => orders.find((o) => o.orderId === activeOrderId),
    [orders, activeOrderId],
  );
  const activeMessages = messages[activeOrderId] || [];

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [activeMessages]);

  async function send() {
    if (!text.trim() || !activeOrderId || sending) return;
    setSending(true);
    try {
      const res = await fetch("/api/chat/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: activeOrderId,
          senderType: "frontdesk",
          senderId: frontdeskId,
          text,
        }),
      });
      const payload = await res.json().catch(() => null);
      if (res.ok && payload?.data) {
        const msg = payload.data as Msg;
        setMessages((prev) => ({
          ...prev,
          [msg.orderId]: appendUnique(prev[msg.orderId] || [], msg),
        }));
        setText("");
      }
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
