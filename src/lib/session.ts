// Enkel, kakobaserad åtkomstspärr. Ingen databas krävs för MVP:
// koden kollas mot ACCESS_CODES i /api/verify-code (server-side, aldrig
// synlig för klienten), och vid rätt kod sätts en signerad kaka som
// middleware.ts kollar på alla skyddade sidor.

export const COOKIE_NAME = "hp_access";
const TOKEN_MESSAGE = "hp-access-granted";

async function hmacHex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function getExpectedToken(): Promise<string> {
  const secret = process.env.SESSION_SECRET || "dev-secret-change-me";
  return hmacHex(secret, TOKEN_MESSAGE);
}

export function getValidCodes(): string[] {
  const raw = process.env.ACCESS_CODES || "";
  return raw
    .split(",")
    .map((c) => c.trim().toUpperCase())
    .filter(Boolean);
}
