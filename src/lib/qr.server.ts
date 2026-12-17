import { createHmac, timingSafeEqual } from "crypto";

export type QrPayload = {
  pid: string;
  uid: string;
  exp: number;
  emergency: boolean;
  jti?: string;
};

function secret() {
  const value = process.env["MEDIVAULT_QR_SECRET"];
  if (value) return value;
  const fallbackSeed =
    process.env["SUPABASE_PROJECT_ID"] ||
    process.env["VITE_SUPABASE_PROJECT_ID"] ||
    "ngxlpdcqqzrvjobzzqfb";
  console.warn("[QR] MEDIVAULT_QR_SECRET is not set; using derived fallback key. Set MEDIVAULT_QR_SECRET in Vercel for production.");
  return `mv-fallback-${fallbackSeed}`;
}

function b64url(input: string) {
  return Buffer.from(input, "utf8").toString("base64url");
}

function sign(data: string) {
  return createHmac("sha256", secret()).update(data).digest("base64url");
}

export function signQrToken(payload: QrPayload) {
  const body = b64url(JSON.stringify(payload));
  return `MV1.${body}.${sign(body)}`;
}

export function verifyQrToken(token: string): QrPayload {
  const parts = token.trim().split(".");
  if (parts.length !== 3 || parts[0] !== "MV1") throw new Error("This is not a valid MediVault code.");
  const [, body, signature] = parts as [string, string, string];
  const expected = sign(body);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    throw new Error("This code's digital signature is invalid.");
  }
  const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as QrPayload;
  if (payload.exp < Date.now()) throw new Error("This code has expired. Ask the patient to refresh it.");
  return payload;
}
