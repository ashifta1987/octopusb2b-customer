import Link from "next/link";
import {revalidatePath} from "next/cache";
import {redirect} from "next/navigation";
import {getViewer} from "@/lib/viewer";
import {workspace} from "@/lib/customer-workspace";
import {Card,formatDate} from "@/components/detail";
import {ActionForm,field,type FormState} from "@/components/forms";
import {ButtonLink} from "@/components/catalogue/parts";

async function update(org:string,op:"invite"|"cancel"|"remove"|"role",id:string,_:FormState,form:FormData):Promise<FormState>{
 "use server";
 const {user,supabase,orgIds}=await getViewer();
 if(!user||!orgIds.includes(org))return {ok:false,message:"Sign in as the company owner."};
 if(op==="remove"&&!form.has("confirm"))return {ok:false,message:"Confirm removal first."};
 const {error,data}=await workspace(supabase,op,{org,id,email:String(form.get("email")??"").trim(),access:String(form.get("access")??"")});
 if(error||!data?.ok)return {ok:false,message:error?.message.includes("CHANGE_REVIEWER_FIRST")?"Choose another budget reviewer before changing access.":"Check the invitation, company role and email. A login can belong to only one company."};
 revalidatePath("/", "layout");
 redirect("/settings/team?business="+op);
}

export async function BusinessTeam({done}:{done?:string}){
 const {user,orgIds,supabase}=await getViewer();
 if(!user)redirect("/sign-in?next=/settings/team");
 if(!orgIds.length)return <Card title="Join or create a company"><ButtonLink href="/account/invitations">Check invitations</ButtonLink>{" "}<ButtonLink href="/settings#company">Company details</ButtonLink></Card>;
 const companies=await supabase.from("organizations").select("id,name").in("id",orgIds).returns<{id:string;name:string}[]>();
 const updates:Record<string,string>={invite:"Invitation saved. Ask the recipient to sign in with the invited email and open My invitations within seven days. No email was sent.",role:"Company role updated. Set a new spending limit for this buyer if needed.",cancel:"Invitation cancelled.",remove:"Company membership removed."};
 return <div className="mb-5 space-y-4">
  {done&&Object.hasOwn(updates,done)&&<p role="status" className="rounded-card border border-line bg-blue-50 p-4 text-sm">{updates[done]}</p>}
  <div className="flex flex-wrap gap-2"><ButtonLink href="/orders/approvals" primary>Approvals and spending limits</ButtonLink><ButtonLink href="/account/invitations">My invitations</ButtonLink></div>
  {await Promise.all(orgIds.map(async org=>{
    const {data}=await workspace(supabase,"team",{org});
    const company=companies.data?.find(x=>x.id===org)?.name;
    if(!data)return <Card key={org} title="Company team"><p role="alert">The team could not be loaded. Refresh to try again.</p></Card>;
    return <Card key={org} title={company??"Company team"}>
      <p className="text-sm text-slate-600">Members can read company records. Buyers can order within their approved limit. Other purchases go to the owner. Manage dropshipping permissions separately below.</p>
      <ul className="my-3 divide-y divide-line">{data.members.map(m=><li key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
        <div><strong>{m.name}</strong> · <span className="capitalize">{m.role}</span><p>{m.email}</p></div>
        {data.owner&&m.direct&&m.id!==user.id&&m.role!=="owner"&&<details>
          <summary className="cursor-pointer font-semibold text-primary">Manage access</summary>
          <ActionForm action={update.bind(null,org,"role",m.id)} submit="Change company role">
            <input type="hidden" name="access" value={m.role==="buyer"?"viewer":"buyer"}/>
            <p className="mt-2">Switch to {m.role==="buyer"?"viewer":"buyer"} and clear the existing spending limit.</p>
          </ActionForm>
          <ActionForm action={update.bind(null,org,"remove",m.id)} submit="Remove member" className="mt-3">
            <label><input required type="checkbox" name="confirm"/> Remove this person from the company and its connected services</label>
          </ActionForm>
        </details>}
      </li>)}</ul>
      {data.owner&&<>
        <details className="rounded-control border border-line p-3">
          <summary className="cursor-pointer font-semibold text-primary">Invite a company member</summary>
          <ActionForm action={update.bind(null,org,"invite","")} submit="Create invitation" className="mt-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm">Work email<input className={field} required type="email" maxLength={200} name="email"/></label>
              <label className="text-sm">Company role<select name="access" className={field}><option value="viewer">Viewer</option><option value="buyer">Buyer</option></select></label>
            </div>
            <p className="mt-2 text-sm text-slate-600">The recipient can accept in the portal for seven days using this verified email. This invitation grants no dropshipping role.</p>
          </ActionForm>
        </details>
        {data.invitations.map(i=><div className="py-3 text-sm" key={i.id}>{i.email} · {i.access} · Expires {formatDate(i.expires_at)}
         <ActionForm action={update.bind(null,org,"cancel",i.id)} submit="Cancel invitation"><input type="hidden" name="id" value={i.id}/></ActionForm>
        </div>)}
      </>}
    </Card>;
  }))}
 </div>;
}
