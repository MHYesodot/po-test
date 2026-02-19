import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { getSessionUser } from "@/lib/userDirectory";

export default async function NewPostPage() {
  const session = await getServerSession(authOptions);
  const me = getSessionUser(session);
  if (!me?.id) redirect("/auth");

  redirect("/");
}
