"use server";

import { getViewer } from "@/lib/viewer";
import { requestForOcto } from "./bridge";
import { appHost } from "@/lib/hosts";

type Row = { id: string; author: string; content: string };
type Result =
  { error: string } | { id: string; rows: Row[]; handedOff: boolean };

export async function send(
  id: string | null,
  message: string,
): Promise<Result> {
  if (
    typeof message !== "string" ||
    !message.trim() ||
    message.length > 4000 ||
    (id !== null && (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)))
  )
    return { error: "Check the message and try again." };
  const { user, orgIds, supabase } = await getViewer();
  if (!user || orgIds.length !== 1)
    return { error: "Please sign in with one company to chat." };
  if (id) {
    const { data } = await supabase
      .from("assistant_session_mine_view")
      .select("id")
      .eq("customer_user_id", user.id)
      .eq("org_id", orgIds[0])
      .eq("id", id)
      .neq("status", "closed")
      .maybeSingle();
    if (!data)
      return {
        error: "This conversation is no longer available. Refresh the page.",
      };
  }
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session || session.user.id !== user.id)
    return { error: "Please sign in again." };
  try {
    const response = await fetch(
      requestForOcto(
        process.env.VERCEL_ENV,
        process.env.NEXT_PUBLIC_SUPABASE_URL,
        session,
        id,
        message.trim(),
        appHost("hq", process.env.VERCEL_ENV),
      ),
    );
    const body = await response.json();
    if (!response.ok)
      return {
        error:
          typeof body.error === "string" ? body.error : "Octo is unavailable.",
      };
    if (!body.session_id || (id && id !== body.session_id)) throw Error();
    return {
      id: body.session_id,
      handedOff: !!body.escalated,
      rows: body.messages.map(({ id, author, content }: Row) => ({
        id,
        author,
        content,
      })),
    };
  } catch {
    return {
      error:
        "Could not confirm delivery. Refresh to check your chat before retrying.",
    };
  }
}
