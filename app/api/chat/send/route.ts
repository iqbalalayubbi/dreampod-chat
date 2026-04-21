import { NextRequest, NextResponse } from "next/server";
import { createMessage } from "@/lib/mock-store";
import { pusherServer } from "@/lib/pusher-server";
import { orderChannel } from "@/lib/channel";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { orderId, senderType, senderId, text } = body;

    if (!orderId || !senderType || !senderId || !text) {
      return NextResponse.json({ error: "invalid payload" }, { status: 400 });
    }

    const msg = createMessage({ orderId, senderType, senderId, text });

    await pusherServer.trigger(orderChannel(orderId), "message.sent", msg);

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
