import { NextRequest, NextResponse } from "next/server";
import { createCustomerSession } from "@/lib/mock-store";
import { pusherServer } from "@/lib/pusher-server";
import { frontdeskChannel } from "@/lib/channel";

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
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

  // Best-effort realtime notification: a misconfigured or unavailable Soketi
  // server must not prevent the session creation REST response from succeeding.
  try {
    await pusherServer.trigger(frontdeskChannel(frontdeskId), "order.created", {
      order: data,
    });
  } catch (realtimeError) {
    console.warn(
      "[customer-session] Realtime trigger failed (non-fatal):",
      realtimeError instanceof Error
        ? realtimeError.message
        : realtimeError,
    );
  }

  return NextResponse.json({ data });
}
