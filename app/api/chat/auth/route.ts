import { NextRequest, NextResponse } from "next/server";
import { pusherServer } from "@/lib/pusher-server";
import { getOrder } from "@/lib/mock-store";

async function parseAuthBody(req: NextRequest) {
  const contentType = req.headers.get("content-type") || "";

  if (contentType.includes("application/json")) {
    return (await req.json()) as Record<string, unknown>;
  }

  if (
    contentType.includes("application/x-www-form-urlencoded") ||
    contentType.includes("multipart/form-data")
  ) {
    const form = await req.formData();
    return Object.fromEntries(form.entries());
  }

  const raw = await req.text();
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return Object.fromEntries(new URLSearchParams(raw));
  }
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await parseAuthBody(req);
  } catch {
    return NextResponse.json({ error: "INVALID_AUTH_PAYLOAD" }, { status: 400 });
  }

  const socketId = String(body.socket_id || "");
  const channel = String(body.channel_name || "");
  const userId = String(body.user_id || "");
  const role = (body.role as "customer" | "frontdesk") || "customer";

  if (!socketId || !channel) {
    return NextResponse.json({ error: "MISSING_AUTH_FIELDS" }, { status: 400 });
  }

  const orderMatch = channel.match(/^private-order-(.+)$/);
  if (orderMatch) {
    const orderId = orderMatch[1];
    const order = getOrder(orderId);
    if (!order)
      return NextResponse.json({ error: "ORDER_NOT_FOUND" }, { status: 404 });

    if (role === "customer" && userId !== order.customerId) {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }
    if (role === "frontdesk" && userId !== order.frontdeskId) {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }

    const authResponse = pusherServer.authorizeChannel(socketId, channel);
    return NextResponse.json(authResponse);
  }

  const frontdeskMatch = channel.match(/^private-frontdesk-(.+)$/);
  if (frontdeskMatch) {
    const frontdeskId = frontdeskMatch[1];
    if (role !== "frontdesk" || userId !== frontdeskId) {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }

    const authResponse = pusherServer.authorizeChannel(socketId, channel);
    return NextResponse.json(authResponse);
  }

  return NextResponse.json({ error: "INVALID_CHANNEL" }, { status: 400 });
}
