/**
 * Centralized chat API client.
 *
 * Routes all chat API calls through one place so the UI never contains
 * scattered fetch() calls. Supports two modes:
 *
 *   NEXT_PUBLIC_CHAT_API_MODE=local  → use existing Next.js mock routes (default)
 *   NEXT_PUBLIC_CHAT_API_MODE=go     → use Go backend at NEXT_PUBLIC_API_BASE_URL/v1/chats
 */

// ---------------------------------------------------------------------------
// Mode helpers
// ---------------------------------------------------------------------------

export type ApiMode = "local" | "go";

export function getChatApiMode(): ApiMode {
  return process.env.NEXT_PUBLIC_CHAT_API_MODE === "go" ? "go" : "local";
}

function getApiBaseUrl(): string {
  return process.env.NEXT_PUBLIC_API_BASE_URL ?? "";
}

// ---------------------------------------------------------------------------
// Auth token (bearer injection from existing auth storage)
// ---------------------------------------------------------------------------

function getBearerToken(): string | null {
  if (typeof window === "undefined") return null;
  return (
    localStorage.getItem("auth_token") ??
    sessionStorage.getItem("auth_token") ??
    null
  );
}

function jsonHeaders(): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const token = getBearerToken();
  if (token) headers["Authorization"] = `Bearer ${token}`;
  return headers;
}

// ---------------------------------------------------------------------------
// Error normalization
// ---------------------------------------------------------------------------

export class ChatApiError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly code?: string,
  ) {
    super(message);
    this.name = "ChatApiError";
  }
}

async function parseErrorResponse(res: Response): Promise<ChatApiError> {
  try {
    const body = (await res.json()) as { error?: string; message?: string; code?: string };
    return new ChatApiError(
      body.error ?? body.message ?? `HTTP ${res.status}`,
      res.status,
      body.code,
    );
  } catch {
    return new ChatApiError(`HTTP ${res.status}`, res.status);
  }
}

// ---------------------------------------------------------------------------
// Shared / normalized message type used by UI
// ---------------------------------------------------------------------------

export type ChatMessage = {
  id: string;
  roomId: string;
  orderId: string;
  senderType: "customer" | "frontdesk";
  senderId: string;
  text: string;
  createdAt: string;
};

// ---------------------------------------------------------------------------
// Go backend response shapes
// ---------------------------------------------------------------------------

type GoMessage = {
  id: string;
  room_id: string;
  sender_type: string;
  sender_id: string;
  body: string;
  occurred_at: string;
};

// ---------------------------------------------------------------------------
// Local (mock) backend response shapes
// ---------------------------------------------------------------------------

type LocalMessage = {
  id: string;
  orderId: string;
  roomId: string;
  senderType: "customer" | "frontdesk";
  senderId: string;
  text: string;
  createdAt: string;
};

// ---------------------------------------------------------------------------
// Mapping functions
// ---------------------------------------------------------------------------

export function mapGoMessage(msg: GoMessage, orderId = ""): ChatMessage {
  return {
    id: msg.id,
    roomId: msg.room_id,
    orderId,
    senderType: msg.sender_type === "frontdesk" ? "frontdesk" : "customer",
    senderId: msg.sender_id,
    text: msg.body,
    createdAt: msg.occurred_at,
  };
}

export function mapLocalMessage(msg: LocalMessage): ChatMessage {
  return {
    id: msg.id,
    roomId: msg.roomId,
    orderId: msg.orderId,
    senderType: msg.senderType,
    senderId: msg.senderId,
    text: msg.text,
    createdAt: msg.createdAt,
  };
}

// ---------------------------------------------------------------------------
// GET messages
// ---------------------------------------------------------------------------

/**
 * Go: GET /v1/chats/:roomId/messages?before_id=&limit=
 */
export async function fetchGoMessages(
  roomId: string,
  params: { before_id?: string; limit?: number } = {},
): Promise<ChatMessage[]> {
  const url = new URL(`${getApiBaseUrl()}/v1/chats/${encodeURIComponent(roomId)}/messages`);
  if (params.before_id) url.searchParams.set("before_id", params.before_id);
  if (params.limit != null) url.searchParams.set("limit", String(params.limit));

  const res = await fetch(url.toString(), { headers: jsonHeaders() });
  if (!res.ok) throw await parseErrorResponse(res);

  const body = (await res.json()) as { data?: GoMessage[] } | GoMessage[];
  const items: GoMessage[] = Array.isArray(body) ? body : (body.data ?? []);
  return items.map((m) => mapGoMessage(m));
}

/**
 * Local: GET /api/chat/messages?orderId=
 */
export async function fetchLocalMessages(orderId: string): Promise<ChatMessage[]> {
  const res = await fetch(`/api/chat/messages?orderId=${encodeURIComponent(orderId)}`);
  if (!res.ok) throw await parseErrorResponse(res);

  const body = (await res.json()) as { data?: LocalMessage[] };
  return (body.data ?? []).map(mapLocalMessage);
}

/**
 * Unified: fetch messages based on NEXT_PUBLIC_CHAT_API_MODE.
 *
 * Pass both roomId (Go) and orderId (local) so this function can route
 * to the correct backend without the caller needing to know the mode.
 */
export async function fetchMessages(
  roomId: string,
  orderId: string,
  params: { before_id?: string; limit?: number } = {},
): Promise<ChatMessage[]> {
  if (getChatApiMode() === "go") {
    return fetchGoMessages(roomId, params);
  }
  return fetchLocalMessages(orderId);
}

// ---------------------------------------------------------------------------
// POST message (send)
// ---------------------------------------------------------------------------

/**
 * Go: POST /v1/chats/:roomId/messages
 */
export async function sendGoMessage(
  roomId: string,
  payload: { sender_type: string; sender_id: string; body: string },
): Promise<ChatMessage> {
  const res = await fetch(
    `${getApiBaseUrl()}/v1/chats/${encodeURIComponent(roomId)}/messages`,
    {
      method: "POST",
      headers: jsonHeaders(),
      body: JSON.stringify(payload),
    },
  );
  if (!res.ok) throw await parseErrorResponse(res);

  const body = (await res.json()) as { data?: GoMessage } | GoMessage;
  const msg: GoMessage = "data" in body && body.data ? body.data : (body as GoMessage);
  return mapGoMessage(msg);
}

/**
 * Local: POST /api/chat/send
 */
export async function sendLocalMessage(payload: {
  orderId: string;
  senderType: string;
  senderId: string;
  text: string;
}): Promise<ChatMessage> {
  const res = await fetch("/api/chat/send", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw await parseErrorResponse(res);

  const body = (await res.json()) as { data: LocalMessage };
  return mapLocalMessage(body.data);
}

/**
 * Unified: send message based on NEXT_PUBLIC_CHAT_API_MODE.
 */
export async function sendMessage(params: {
  roomId: string;
  orderId: string;
  senderType: "customer" | "frontdesk";
  senderId: string;
  text: string;
}): Promise<ChatMessage> {
  if (getChatApiMode() === "go") {
    return sendGoMessage(params.roomId, {
      sender_type: params.senderType,
      sender_id: params.senderId,
      body: params.text,
    });
  }
  return sendLocalMessage({
    orderId: params.orderId,
    senderType: params.senderType,
    senderId: params.senderId,
    text: params.text,
  });
}

// ---------------------------------------------------------------------------
// TODO: Subsequent endpoint migrations
// ---------------------------------------------------------------------------

// TODO: GET /v1/chats/orders/:orderId  — migrate order detail lookup
// TODO: GET /v1/chats?pod_id=&page=&size= — migrate room/chat list for frontdesk
// TODO: GET /v1/chats/:roomId           — migrate single room detail fetch
// TODO: POST /v1/chats/:roomId/signals  — typing indicators and other signals
// TODO: POST /v1/chats/pods/:podId/presence — pod presence tracking
