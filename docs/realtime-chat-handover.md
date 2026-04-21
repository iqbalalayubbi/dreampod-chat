# Realtime Chat Handover (Customer, Frontdesk, API)

Dokumen ini menjelaskan implementasi fitur realtime chat pada project saat ini, agar tim lain dapat:

1. Memahami alur client customer dan client frontdesk.
2. Menggunakan kontrak API yang sama pada client lain (non Next.js).
3. Memigrasikan API server ke Golang tanpa mengubah perilaku bisnis inti.

Template OpenAPI YAML:

1. `docs/openapi-chat.yaml`

## 1) Arsitektur Ringkas

Komponen saat ini:

1. Client Customer (`app/customer/page.tsx`)
2. Client Frontdesk (`app/frontdesk/page.tsx`)
3. API Server (Route Handler Next.js di `app/api/chat/*`)
4. Realtime broker menggunakan protokol Pusher (Soketi)

Pola event:

1. Client kirim pesan ke `POST /api/chat/send`
2. Server simpan pesan ke store
3. Server trigger event `message.sent` ke channel order: `private-order-{orderId}`
4. Server trigger event inbox frontdesk (`order.message`) ke channel: `private-frontdesk-{frontdeskId}`
5. Saat customer session baru dibuat, server trigger `order.created` ke `private-frontdesk-{frontdeskId}`

## 2) Entitas Data Utama

### 2.1 ChatMessage

```ts
type ChatMessage = {
  id: string;
  orderId: string;
  roomId: string;
  senderType: "customer" | "frontdesk";
  senderId: string;
  text: string;
  createdAt: string; // ISO datetime
};
```

### 2.2 OrderRoomLink

```ts
type OrderRoomLink = {
  orderId: string;
  roomId: string;
  customerId: string;
  frontdeskId: string;
  status: "active" | "closed";
};
```

Catatan implementasi saat ini:

1. Store masih in-memory (`lib/mock-store.ts`) menggunakan `globalThis.__dreampodChatStore`.
2. Data akan hilang saat process restart.

## 3) Realtime Contract (Pusher/Soketi)

### 3.1 Channel naming

Format channel order (room chat):

```txt
private-order-{orderId}
```

Contoh:

```txt
private-order-ORD-1003
```

Format channel inbox frontdesk:

```txt
private-frontdesk-{frontdeskId}
```

Contoh:

```txt
private-frontdesk-FD-1
```

### 3.2 Event naming

Event yang dipublish server:

```txt
message.sent
order.created
order.message
```

Payload event:

1. `message.sent` => objek `ChatMessage`
2. `order.created` => `{ order: OrderRoomLink }`
3. `order.message` => `{ order: OrderRoomLink, message: ChatMessage }`

### 3.3 Private channel authorization

Endpoint auth:

```txt
POST /api/chat/auth
```

Request body dari `pusher-js` dapat berupa:

1. `application/x-www-form-urlencoded` (default pusher-js)
2. `application/json`

Field minimum:

1. `socket_id`
2. `channel_name`
3. `user_id` (ditambahkan via params client)
4. `role` (`customer` atau `frontdesk`)

Aturan authorization:

1. Channel wajib cocok pola `private-order-(.+)`.
2. `role=customer` hanya boleh join jika `user_id === order.customerId`.
3. `role=frontdesk` hanya boleh join jika `user_id === order.frontdeskId`.
4. Channel `private-frontdesk-(.+)` hanya boleh di-join oleh role `frontdesk` dengan `user_id` yang sama dengan `frontdeskId` di channel.

## 4) API Contract

## 4.1 Create customer session

Endpoint:

```txt
POST /api/chat/customer-session
```

Request body:

```json
{
  "frontdeskId": "FD-1"
}
```

`frontdeskId` optional, default `FD-1`.

Success response:

```json
{
  "data": {
    "orderId": "ORD-1003",
    "roomId": "ROOM-103",
    "customerId": "CUS-3",
    "frontdeskId": "FD-1",
    "status": "active"
  }
}
```

Side effect realtime:

1. Trigger `order.created` ke `private-frontdesk-{frontdeskId}`.

## 4.2 Get active orders for frontdesk

Endpoint:

```txt
GET /api/chat/orders?frontdeskId=FD-1
```

Error:

1. `400` jika `frontdeskId` kosong.

Success response:

```json
{
  "data": [
    {
      "orderId": "ORD-1003",
      "roomId": "ROOM-103",
      "customerId": "CUS-3",
      "frontdeskId": "FD-1",
      "status": "active"
    }
  ]
}
```

## 4.3 Get messages by order

Endpoint:

```txt
GET /api/chat/messages?orderId=ORD-1003
```

Error:

1. `400` jika `orderId` kosong.

Success response:

```json
{
  "data": [
    {
      "id": "message-id",
      "orderId": "ORD-1003",
      "roomId": "ROOM-103",
      "senderType": "customer",
      "senderId": "CUS-3",
      "text": "Halo",
      "createdAt": "2026-04-21T10:00:00.000Z"
    }
  ]
}
```

## 4.4 Send message

Endpoint:

```txt
POST /api/chat/send
```

Request body:

```json
{
  "orderId": "ORD-1003",
  "senderType": "customer",
  "senderId": "CUS-3",
  "text": "Halo frontdesk"
}
```

Validation:

1. Semua field wajib ada (`orderId`, `senderType`, `senderId`, `text`).

Behavior:

1. Simpan message.
2. Trigger realtime `message.sent` ke `private-order-{orderId}`.
3. Trigger realtime `order.message` ke `private-frontdesk-{frontdeskId}`.

Response:

```json
{
  "data": {
    "id": "generated-id",
    "orderId": "ORD-1003",
    "roomId": "ROOM-103",
    "senderType": "customer",
    "senderId": "CUS-3",
    "text": "Halo frontdesk",
    "createdAt": "2026-04-21T10:00:00.000Z"
  }
}
```

Error:

1. `400` invalid payload.
2. `404` `ORDER_NOT_FOUND`.
3. `500` internal error.

## 4.5 Authorize private channel

Endpoint:

```txt
POST /api/chat/auth
```

Success response mengikuti format auth Pusher:

```json
{
  "auth": "app-key:signature"
}
```

Error:

1. `400` `INVALID_AUTH_PAYLOAD`, `MISSING_AUTH_FIELDS`, `INVALID_CHANNEL`
2. `403` `FORBIDDEN`
3. `404` `ORDER_NOT_FOUND`

## 5) Alur Client Customer

Referensi implementasi: `app/customer/page.tsx`.

Alur:

1. Saat halaman load, client memanggil `POST /api/chat/customer-session`.
2. Simpan `customerId`, `orderId`, `roomId` dari response.
3. Fetch histori awal `GET /api/chat/messages?orderId=...`.
4. Subscribe channel realtime `private-order-{orderId}`.
5. Saat user kirim pesan:
   1. `POST /api/chat/send`
   2. Tambah ke state lokal dari response.
6. Saat event `message.sent` diterima, append ke state dengan dedup berdasarkan `id`.

Catatan:

1. Dedup penting supaya pesan tidak double (karena bisa datang dari response send dan dari event realtime).

## 6) Alur Client Frontdesk

Referensi implementasi: `app/frontdesk/page.tsx`.

Alur:

1. Fetch order aktif sekali saat mount atau saat `frontdeskId` berubah:
   1. `GET /api/chat/orders?frontdeskId=...`
2. Subscribe channel inbox realtime frontdesk:
   1. `private-frontdesk-{frontdeskId}`
3. Saat event `order.created`, update list order secara realtime (tanpa polling interval).
4. Saat event `order.message`, update list inbox dan cache pesan per order secara realtime.
5. Ketika order aktif dipilih, fetch histori awal:
   1. `GET /api/chat/messages?orderId={activeOrderId}`
6. Saat frontdesk kirim pesan:
   1. `POST /api/chat/send`
   2. Append ke state lokal (dedup id).

## 7) Environment Variables

Contoh konfigurasi Soketi TLS:

```env
NEXT_PUBLIC_PUSHER_KEY=app-key
NEXT_PUBLIC_PUSHER_HOST=soket.xenopati.my.id
NEXT_PUBLIC_PUSHER_PORT=443
NEXT_PUBLIC_PUSHER_SCHEME=https

PUSHER_APP_ID=app-id
PUSHER_KEY=app-key
PUSHER_SECRET=app-secret
PUSHER_HOST=soket.xenopati.my.id
PUSHER_PORT=443
PUSHER_SCHEME=https
```

Catatan:

1. Untuk akses via ngrok di mode dev, `next.config.ts` sudah menambahkan:
   1. `allowedDevOrigins: ["*.ngrok-free.dev"]`

## 8) Catatan Penting Migrasi ke Go

Jika API dipindah ke Golang dan client dipisah dari Next.js:

1. Pertahankan kontrak endpoint + payload yang sama agar client tidak perlu dirombak besar.
2. Pertahankan format channel:
   1. `private-order-{orderId}`
   2. `private-frontdesk-{frontdeskId}`
3. Pertahankan event:
   1. `message.sent`
   2. `order.created`
   3. `order.message`
4. Pastikan auth endpoint Go menerima body form-urlencoded dari pusher-js (`socket_id`, `channel_name`, dst).
5. Store message/order wajib persistent (PostgreSQL/MySQL) menggantikan in-memory mock.
6. Untuk scale horizontal, gunakan pub/sub (Redis/NATS/Kafka) jika event dipublish dari beberapa instance API.

## 9) Rekomendasi Implementasi Go (Minimum)

Layer minimum:

1. HTTP API (Gin/Fiber/Echo)
2. DB repository:
   1. orders
   2. messages
3. Realtime publisher:
   1. client Pusher protocol ke Soketi (server-side trigger)
4. Auth signer endpoint:
   1. generate signature private channel sesuai spec Pusher

Endpoint minimum di Go:

1. `POST /api/chat/customer-session`
2. `GET /api/chat/orders`
3. `GET /api/chat/messages`
4. `POST /api/chat/send`
5. `POST /api/chat/auth`

## 10) Quick Test Scenario (untuk QA lintas tim)

1. Buka 1 tab customer, pastikan session baru tercipta.
2. Buka 1 tab frontdesk dengan `frontdeskId` yang sesuai.
3. Pastikan order customer muncul di list frontdesk.
   1. Tanpa menunggu polling interval.
4. Kirim pesan dari customer:
   1. harus muncul langsung di customer.
   2. harus muncul realtime di frontdesk.
5. Balas dari frontdesk:
   1. harus muncul langsung di frontdesk.
   2. harus muncul realtime di customer.
6. Uji authorization:
   1. customer lain tidak boleh subscribe order yang bukan miliknya.

## 11) Rekomendasi API Tambahan (Setelah Parity Baseline)

Endpoint di bawah ini tidak wajib untuk parity awal, tetapi direkomendasikan saat backend dipisah ke Go dan masuk fase production:

1. `GET /api/chat/orders/{orderId}`
   1. Ambil detail order tunggal untuk validasi akses dan metadata room.
2. `POST /api/chat/orders/{orderId}/close`
   1. Menutup room chat (status `closed`) agar frontdesk bisa memproses antrian dengan lifecycle yang jelas.
3. `GET /api/chat/messages?orderId=...&cursor=...&limit=...`
   1. Ubah list message ke pagination cursor untuk histori panjang.
4. `POST /api/chat/messages/{messageId}/read`
   1. Read receipt minimal untuk analitik SLA dan UX inbox.
5. `GET /api/chat/orders?frontdeskId=...&cursor=...&limit=...`
   1. Pagination inbox frontdesk agar efisien saat order aktif sangat banyak.
6. `GET /api/chat/health/realtime`
   1. Health endpoint untuk verifikasi konektivitas ke Soketi + kredensial.

Rekomendasi kontrak teknis:

1. Standarkan error payload: `code`, `message`, `details`, `requestId`.
2. Gunakan auth JWT/Bearer untuk endpoint bisnis, sementara `/api/chat/auth` tetap dipakai khusus channel signing.
3. Tambahkan idempotency key di `POST /api/chat/send` untuk mencegah duplicate send saat retry jaringan.
4. Simpan `clientMessageId` dari client agar dedup lintas device dan lintas retry konsisten.
5. Tambahkan observability:
   1. structured logging
   2. trace id
   3. metrics publish event success/failure
6. Buat versioning sejak awal, misal `/api/v1/chat/...`, agar migrasi contract berikutnya lebih aman.

---

Dokumen ini menggambarkan perilaku implementasi saat ini (baseline). Saat migrasi ke Go, disarankan menjaga backward compatibility kontrak API/event dahulu, lalu optimasi internal secara bertahap.
