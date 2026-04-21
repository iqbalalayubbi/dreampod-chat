import { NextRequest, NextResponse } from "next/server";
import { createCustomerSession } from "@/lib/mock-store";

export async function POST(req: NextRequest) {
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
  return NextResponse.json({ data });
}
