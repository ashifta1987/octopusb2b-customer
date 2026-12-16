import {workspace} from "@/lib/customer-workspace";
import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { rpc } from "@/lib/rpc";
import { ActionForm, type FormState } from "@/components/forms";

async function accept(_: FormState, form: FormData): Promise<FormState> {
  "use server";
  const id = String(form.get("invite") ?? "");
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))
    return { ok: false, message: "Refresh the page to check this invitation." };
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) redirect("/sign-in?next=/account/invitations");
  if(form.has("direct")){
    const answer=await workspace(client,form.get("direct")==="accept"?"accept":"decline",{id});
    if(!answer.data?.ok)return {ok:false,message:"Check that the invitation is current and this login has no existing company."};
    revalidatePath("/","layout");
    redirect("/octo");
  }
  // The RPC checks confirmed email, expiry and membership under a row lock.
  const { error } = await rpc(client, "ds_team_invite_accept", { p_id: id });
  if (error) return { ok: false, message: "Unable to join. Check your sign-in email or ask the team owner for a new invitation." };
  revalidatePath("/", "layout");
  redirect("/octo");
}

export default async function Invitations() {
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) redirect("/sign-in?next=/account/invitations");
  const { data, error } = await rpc(client, "ds_team_invites_for_me");
  const direct=await workspace(client,"invitations");
  const invites = Array.isArray(data) ? data : [];
  return (
    <main className="customer-content mx-auto max-w-xl space-y-4 px-5 py-10">
      <h1 className="text-xl font-semibold text-heading">Team invitations</h1>
      {error || direct.error ? <p role="alert">We could not load your invitations. Please refresh.</p> :
        !invites.length && !direct.data?.length ? <p>No pending invitations for this email.</p> :
        <p>Choose the company you work with. Your login can join one company.</p>}
      {direct.data?.map(invite=><section key={invite.id} className="rounded-card border border-line bg-white p-5">
        <h2 className="font-semibold">{invite.company}</h2>
        <p className="text-sm">Company {invite.access} · Expires {new Date(invite.expires_at).toUTCString()}</p>
        <div className="flex flex-wrap gap-3">{["accept","decline"].map(choice=>
         <ActionForm key={choice} action={accept} submit={choice==="accept"?"Join company":"Decline invitation"}>
          <input type="hidden" name="invite" value={invite.id}/><input type="hidden" name="direct" value={choice}/>
         </ActionForm>)}</div>
      </section>)}
      {invites.map(invite => {
        if (!invite || typeof invite !== "object" || Array.isArray(invite) ||
            typeof invite.id !== "string" || typeof invite.company !== "string") return null;
        return <section key={invite.id} className="rounded-card border border-line bg-white p-5">
          <h2 className="font-semibold text-heading">{invite.company}</h2>
          <p className="text-sm">{invite.ds_role === "manager" ? "Manager" : "Support"}</p>
          <p className="my-2 text-sm">Company role · {invite.ds_role==="manager"?"Buyer":"Viewer"}{typeof invite.expires_at==="string"?" · Expires "+new Date(invite.expires_at).toUTCString():""}</p>
          <ActionForm action={accept} submit="Join this team">
            <input type="hidden" name="invite" value={invite.id} />
          </ActionForm>
        </section>;
      })}
      <Link className="inline-block text-primary" href="/dashboard">Back to dashboard</Link>
    </main>
  );
}
