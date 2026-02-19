import { signupLocalUser } from "@/lib/auth";
import { createApiResponder } from "@/lib/observability/http";

export async function POST(req: Request) {
  const api = createApiResponder(req, "POST");

  try {
    const body = (await req.json().catch(() => null)) as
    | {
        email?: string;
        username?: string;
        password?: string;
        name?: string;
      }
    | null;

    const email = body?.email?.trim().toLowerCase() ?? "";
    const username = body?.username?.trim() ?? "";
    const password = body?.password ?? "";
    const name = body?.name?.trim() || null;

    if (!email || !username || !password) {
      return api.json({ error: "Missing fields" }, 400);
    }

    if (password.length < 8) {
      return api.json({ error: "Password too short" }, 400);
    }

    const result = await signupLocalUser({ email, username, password, name });
    if (!result.ok) {
      return api.json({ error: "User already exists" }, 409);
    }

    return api.json({ user: result.user }, 201);
  } catch (err: unknown) {
    return api.error(err, 500, { error: "signup_failed" });
  }
}

