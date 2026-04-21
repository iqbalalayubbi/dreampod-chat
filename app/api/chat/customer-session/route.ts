import { NextRequest, NextResponse } from "next/server";
import { createCustomerSession } from "@/lib/mock-store";
import { pusherServer } from "@/lib/pusher-server";
import { frontdeskChannel } from "@/lib/channel";

export async function POST(req: NextRequest) {
  try {
    let body: Record<string, unknown> = {};
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      body = {};
    }

    const frontdeskId =
      typeof body.frontdeskId === "string" && body.frontdeskId.trim()
        ? body.frontdeskId
        : "FD-1";

    const data = createCustomerSession(frontdeskId);

    await pusherServer.trigger(frontdeskChannel(frontdeskId), "order.created", {
      order: data,
    });

    return NextResponse.json({ data });
  } catch (error) {
    console.error("chat/customer-session failed", error);
    return NextResponse.json({ error: "internal error" }, { status: 500 });
  }
}
