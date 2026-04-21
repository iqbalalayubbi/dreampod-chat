# Dreampod Chat

Real-time chat simulation for a hotel booking app — customer ↔ frontdesk via **Soketi (Pusher protocol)**.

## Getting Started

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000):

- `/customer` — Customer chat view
- `/frontdesk` — Frontdesk inbox

## Environment Variables

Copy the template below to `.env.local` and fill in your values.

### Soketi / Pusher connection (client-side)

```env
NEXT_PUBLIC_PUSHER_KEY=app-key
NEXT_PUBLIC_PUSHER_HOST=your-soketi-host
NEXT_PUBLIC_PUSHER_PORT=443
NEXT_PUBLIC_PUSHER_SCHEME=https
```

### Go backend integration (client-side)

```env
# Base URL of the Go API, e.g. https://api.example.com
NEXT_PUBLIC_API_BASE_URL=

# "local" (default) — use Next.js mock routes
# "go"              — use Go backend at NEXT_PUBLIC_API_BASE_URL/v1/chats
NEXT_PUBLIC_CHAT_API_MODE=local
```

### Soketi / Pusher server credentials (server-side, never exposed to browser)

```env
PUSHER_APP_ID=app-id
# Accepts either naming convention (Go migration uses APP_KEY/APP_SECRET):
PUSHER_APP_KEY=app-key     # preferred (Go migration naming)
PUSHER_KEY=app-key         # legacy fallback — used if PUSHER_APP_KEY is absent
PUSHER_APP_SECRET=app-secret  # preferred (Go migration naming)
PUSHER_SECRET=app-secret      # legacy fallback — used if PUSHER_APP_SECRET is absent
PUSHER_HOST=your-soketi-host
PUSHER_PORT=443
PUSHER_SCHEME=https
```

> **Fallback behaviour:** if any of `PUSHER_APP_ID`, `PUSHER_APP_KEY`/`PUSHER_KEY`,
> `PUSHER_APP_SECRET`/`PUSHER_SECRET`, or `PUSHER_HOST` are missing, the server
> logs a warning at startup and realtime events are skipped. REST endpoints
> (`/api/chat/customer-session`, `/api/chat/send`) still return successful
> responses — realtime delivery is best-effort and non-blocking.

## Chat API Mode

| `NEXT_PUBLIC_CHAT_API_MODE` | Messages endpoint | Auth endpoint |
|---|---|---|
| `local` (default) | `POST /api/chat/send`, `GET /api/chat/messages` | `/api/chat/auth` |
| `go` | `POST /v1/chats/:roomId/messages`, `GET /v1/chats/:roomId/messages` | `{API_BASE_URL}/chats/realtime/auth` |

In `go` mode an `Authorization: Bearer <token>` header is injected automatically from `localStorage.auth_token` or `sessionStorage.auth_token`.

## Architecture

```
lib/
  chat-api-client.ts   # Typed API wrapper — local + Go, bearer token, error normalization
  realtime-client.ts   # Pusher factory — mode-aware auth + channel name helpers
  realtime-events.ts   # Event constants, dedupe set, reconnect binding
  channel.ts           # Low-level channel name helpers (server-side)
  mock-store.ts        # In-memory store for local simulation
  pusher-server.ts     # Pusher server SDK instance

app/
  api/chat/            # Next.js API routes (local mode)
  customer/page.tsx    # Customer chat UI
  frontdesk/page.tsx   # Frontdesk inbox UI
```

## Channel Namespaces

| Mode | Room channel | Pod/Frontdesk channel |
|---|---|---|
| local | `private-order-{orderId}` | `private-frontdesk-{frontdeskId}` |
| go | `private-chat.room.{roomId}` | `private-chat.pod.{podId}` |

Presence variants (Go mode): `presence-chat.room.{roomId}`, `presence-chat.pod.{podId}`

## Migration Rollout Checklist

Phase 1 ✅ — Message list + send migrated:

- [x] `GET /v1/chats/:roomId/messages` — fetch message history
- [x] `POST /v1/chats/:roomId/messages` — send message
- [x] Realtime auth via `{API_BASE_URL}/chats/realtime/auth` (go mode)
- [x] Channel names updated to `private-chat.room.*` and `private-chat.pod.*`
- [x] `NEXT_PUBLIC_CHAT_API_MODE` feature flag — backward-compatible local mode unchanged

Phase 2 — Room/order list:

- [ ] `GET /v1/chats?pod_id=&page=&size=` — replace `/api/chat/orders`
- [ ] `GET /v1/chats/:roomId` — replace inline order detail lookups

Phase 3 — Session + signals:

- [ ] `GET /v1/chats/orders/:orderId` — order detail fetch
- [ ] `POST /v1/chats/:roomId/signals` — typing indicators
- [ ] `POST /v1/chats/pods/:podId/presence` — pod presence tracking

Phase 4 — Production hardening:

- [ ] Persistent auth token storage (JWT/session)
- [ ] Pagination for messages (`before_id` / `limit`)
- [ ] Read receipts (`chat.message.read` event)
- [ ] Unread badge (`chat.unread.updated` event)
- [ ] Reconnect soft-refetch (use `bindReconnect` from `lib/realtime-events.ts`)

## QA Scenarios

1. Open `/customer` and `/frontdesk` in two tabs.
2. Customer session auto-created; frontdesk list updates in real time.
3. Send message from customer → appears instantly in both tabs.
4. Reply from frontdesk → appears instantly in both tabs.
5. Refresh customer tab → history loads correctly.
6. Set `NEXT_PUBLIC_CHAT_API_MODE=go` and repeat with Go backend running.

## Learn More

- [Next.js docs](https://nextjs.org/docs)
- [Soketi docs](https://docs.soketi.app)
- [docs/realtime-chat-handover.md](docs/realtime-chat-handover.md) — full API/realtime contract
