import { createApiResponder } from "@/lib/observability/http";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const api = createApiResponder(req, "GET");

  try {
    const publicKey = process.env.VAPID_PUBLIC_KEY || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "";
    return api.json({ publicKey }, 200);
  } catch (err: unknown) {
    return api.error(err, 500, { publicKey: "" });
  }
}
