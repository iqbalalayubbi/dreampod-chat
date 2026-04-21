import { NextRequest, NextResponse } from "next/server";
import { listMessages } from "@/lib/mock-store";

export async function GET(req: NextRequest) {
  const orderId = req.nextUrl.searchParams.get("orderId");
  if (!orderId)
    return NextResponse.json({ error: "orderId required" }, { status: 400 });
  return NextResponse.json({ data: listMessages(orderId) });
}
