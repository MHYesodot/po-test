import crypto from "node:crypto";

export type RealtimeAuthPayload = {
  userId: string;
  exp: number;
};

function base64url(input: Buffer | string) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input);
  return buf
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

export function createRealtimeToken(payload: RealtimeAuthPayload, secret: string) {
  const payloadJson = JSON.stringify(payload);
  const sig = base64url(crypto.createHmac("sha256", secret).update(payloadJson).digest());
  return `${base64url(payloadJson)}.${sig}`;
}
