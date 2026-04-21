import Pusher from "pusher";

// Support both PUSHER_APP_KEY (Go migration naming) and legacy PUSHER_KEY.
// Support both PUSHER_APP_SECRET (Go migration naming) and legacy PUSHER_SECRET.
const appId = process.env.PUSHER_APP_ID;
const key = process.env.PUSHER_APP_KEY ?? process.env.PUSHER_KEY;
const secret = process.env.PUSHER_APP_SECRET ?? process.env.PUSHER_SECRET;
const host = process.env.PUSHER_HOST;
const port = process.env.PUSHER_PORT;
const rawScheme = process.env.PUSHER_SCHEME;
const scheme: "http" | "https" =
  rawScheme === "http" || rawScheme === "https" ? rawScheme : "https";

const missingVars: string[] = [];
if (!appId) missingVars.push("PUSHER_APP_ID");
if (!key) missingVars.push("PUSHER_APP_KEY (or PUSHER_KEY)");
if (!secret) missingVars.push("PUSHER_APP_SECRET (or PUSHER_SECRET)");
if (!host) missingVars.push("PUSHER_HOST");

if (missingVars.length > 0) {
  console.warn(
    `[pusher-server] Realtime disabled — missing env var(s): ${missingVars.join(", ")}. ` +
      "Add them to .env.local to enable realtime features.",
  );
}

// Use empty-string fallbacks so that the Pusher instance is always
// constructible. This prevents the Node.js crypto ERR_INVALID_ARG_TYPE that
// occurs when `undefined` is passed as the HMAC key. Any trigger/auth call
// made with missing credentials will produce a clear network/auth error rather
// than an unhandled low-level crash.
export const pusherServer = new Pusher({
  appId: appId ?? "",
  key: key ?? "",
  secret: secret ?? "",
  host: host ?? "",
  port,
  useTLS: scheme === "https",
});

/** Returns true when all required Pusher/Soketi env vars are present. */
export function isPusherConfigured(): boolean {
  return missingVars.length === 0;
}
