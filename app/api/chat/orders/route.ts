import { NextRequest, NextResponse } from "next/server";
import { listOrdersByFrontdesk } from "@/lib/mock-store";

export async function GET(req: NextRequest) {
  const frontdeskId = req.nextUrl.searchParams.get("frontdeskId");
  if (!frontdeskId)
    return NextResponse.json(
      { error: "frontdeskId required" },
      { status: 400 },
    );
  return NextResponse.json({ data: listOrdersByFrontdesk(frontdeskId) });
}
