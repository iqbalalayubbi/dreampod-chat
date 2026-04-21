import { NextRequest, NextResponse } from "next/server";
import { createMessage, getOrder } from "@/lib/mock-store";
import { pusherServer } from "@/lib/pusher-server";
import { frontdeskChannel, orderChannel } from "@/lib/channel";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { orderId, senderType, senderId, text } = body;

    if (!orderId || !senderType || !senderId || !text) {
      return NextResponse.json({ error: "invalid payload" }, { status: 400 });
    }

    const order = getOrder(orderId);
    if (!order) {
      return NextResponse.json({ error: "ORDER_NOT_FOUND" }, { status: 404 });
    }

    const msg = createMessage({ orderId, senderType, senderId, text });

    // Best-effort realtime delivery: a misconfigured or unavailable Soketi
    // server must not prevent the message from being persisted and returned.
    try {
      await Promise.all([
        pusherServer.trigger(orderChannel(orderId), "message.sent", msg),
        pusherServer.trigger(
          frontdeskChannel(order.frontdeskId),
          "order.message",
          {
            order,
            message: msg,
          },
        ),
      ]);
    } catch (realtimeError) {
      console.warn(
        "[send] Realtime trigger failed (non-fatal):",
        realtimeError instanceof Error
          ? realtimeError.message
          : realtimeError,
      );
    }

    return NextResponse.json({ data: msg });
  } catch (error) {
    const message = error instanceof Error ? error.message : "UNKNOWN_ERROR";
    if (message === "ORDER_NOT_FOUND") {
      return NextResponse.json({ error: "ORDER_NOT_FOUND" }, { status: 404 });
    }
    console.error("chat/send failed", error);
    return NextResponse.json({ error: "internal error" }, { status: 500 });
  }
}
