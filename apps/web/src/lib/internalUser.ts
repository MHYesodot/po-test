import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { getSessionUser } from "@/lib/userDirectory";

export async function getInternalUserIdFromSession(): Promise<string | null> {
  const session = await getServerSession(authOptions);
  const me = getSessionUser(session);
  return me?.id ?? null;
}

