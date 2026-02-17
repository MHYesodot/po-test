import type { NextRequest } from "next/server";
import NextAuth from "next-auth";

import { createApiResponder } from "@/lib/observability/http";
import { authOptions } from "@/lib/auth";

const handler = NextAuth(authOptions);

export async function GET(req: NextRequest) {
	const api = createApiResponder(req, "GET");
	const res = await handler(req);
	return api.response(res);
}

export async function POST(req: NextRequest) {
	const api = createApiResponder(req, "POST");
	const res = await handler(req);
	return api.response(res);
}
