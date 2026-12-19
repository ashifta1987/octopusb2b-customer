import {BusinessTeam} from "./BusinessTeam";
import {redirect} from "next/navigation";
import {revalidatePath} from "next/cache";
import { Shell, preloadShell } from "@/components/shell/Shell";
import {PageHead,Card,formatDate} from "@/components/detail";
import {ButtonLink} from "@/components/catalogue/parts";
import {getViewer} from "@/lib/viewer";
import {rpc} from "@/lib/rpc";
import {humanise} from "@/lib/status";
import {SupportForm as TeamForm} from "@/app/support/SupportForm";
import type {FormState} from "@/components/forms";

type Member={user_id:string;name:string|null;email:string|null;ds_role:string;is_me:boolean};
type Team={my_role:string;dropship_status:string;team:Member[];invites:{id:string;email:string;ds_role:string;expires_at:string}[]};
type Activity={created_at:string;action:string;actor:string;person:string;previous:string|null;access:string|null};
const labels:Record<string,string>={"ds_team.invited":"Invited","ds_team.invite_cancelled":"Cancelled invitation","ds_team.invite_accepted":"Joined","ds_team.role_changed":"Changed role","ds_team.removed":"Removed"};
const path="/settings/team";
const field="block w-full min-w-0 rounded border border-slate-300 bg-white p-2 text-sm";
async function load(){
  const {user,orgIds,supabase}=await getViewer();
  if(!user)redirect("/sign-in?next=/settings/team");
  if(orgIds.length!==1)return null;
  const [settings,members]=await Promise.all([
    rpc(supabase,"ds_settings_page"),
    supabase.from("org_members").select("user_id,member_role").eq("org_id",orgIds[0]).returns<{user_id:string;member_role:string}[]>()
  ]);
  const team=settings.data as unknown as Team|null;
  if(settings.error||members.error||!team||!Array.isArray(team.team)||!Array.isArray(team.invites))return null;
  const roles=new Map(members.data?.map(m=>[m.user_id,m.member_role]));
  const owner=team.my_role==="owner" && roles.get(user.id)==="owner";
  return {team,roles,owner,canEdit:owner&&["on","paused"].includes(team.dropship_status),supabase,user};
}
async function change(kind:string,id:string,_:FormState,form:FormData):Promise<FormState>{
  "use server";
  const ctx=await load();
  if(!ctx?.canEdit)return {ok:false,message:"Only an eligible team owner can make changes."};
  const {team,supabase,user,roles}=ctx;
  const role=String(form.get("role")??"");
  const email=String(form.get("email")??"").trim().toLowerCase();
  const invalid={ok:false,message:"Check the details or refresh to see the latest team."};
  const validRole=role==="manager"||role==="support";
  let result;
  if(kind==="invite" && validRole && email && email.length<=200){
    if(form.has("deliver")){
      const invite=supabase.rpc.bind(supabase) as unknown as (name:string,params:{p_email:string;p_role:string})=>PromiseLike<{error:{message:string}|null}>;
      result=await invite("portal_invite_email",{p_email:email,p_role:role});
    }else result=await rpc(supabase,"ds_team_invite",{p_email:email,p_role:role});
  }else if(kind==="cancel" && team.invites.some(i=>i.id===id)){
    result=await rpc(supabase,"ds_team_invite_cancel",{p_id:id});
  }else{
    const member=team.team.find(m=>m.user_id===id);
    if(!member||member.is_me||id===user.id||member.ds_role==="owner"||!roles.has(id)||roles.get(id)==="owner")return invalid;
    if(kind==="role"&&validRole&&member.ds_role!==role)result=await rpc(supabase,"ds_team_set_role",{p_user:id,p_role:role});
    else if(kind==="remove"&&form.has("confirm"))result=await rpc(supabase,"ds_team_remove",{p_user:id});
    else return invalid;
  }
  if(result.error){
    const code=result.error.message.split(":")[0];
    return {ok:false,message:code==="ALREADY_INVITED"?"An invitation is already pending for this email.":code==="ALREADY_MEMBER"?"This person already belongs to your company.":"Couldn’t confirm the change. Refresh the team list before trying again."};
  }
  revalidatePath("/settings");
  revalidatePath(path);
  redirect(path+"?done="+(kind==="invite"&&form.has("deliver")?"queued":kind));
}
function Roles({value="support"}:{value?:string}){
  return <select className={field} name="role" aria-label="Dropshipping role" defaultValue={value}>{value==="unassigned"&&<option value="unassigned" disabled>Choose a role to grant access</option>}<option value="support">Support</option><option value="manager">Manager</option></select>;
}
export default async function TeamPage({searchParams}:{searchParams:Promise<{done?:string;business?:string}>}){
  preloadShell();
 const ctx=await load();
 const {done,business}=await searchParams;
 const head=<PageHead title="Team access" actions={<ButtonLink href="/settings#team">Settings</ButtonLink>}/>;
 if(!ctx)return <Shell>{head}<BusinessTeam done={business}/></Shell>
 const {team,roles,owner,canEdit,supabase}=ctx;
 const activity=owner?await (supabase.rpc.bind(supabase) as unknown as (name:"customer_team_activity")=>PromiseLike<{data:Activity[]|null;error:unknown}>)("customer_team_activity"):null;
 return <Shell>{head}<BusinessTeam done={business}/><h2 className="mb-2 text-lg font-bold">Dropshipping team</h2>
 <p className="mb-3 text-sm">Your dropshipping role · <strong>{humanise(team.my_role)}</strong></p>
 {done && <p role="status" className="mb-3 rounded border border-blue-200 bg-blue-50 p-3 text-sm">{done==="queued"?"Invitation created and queued for email delivery.":done==="invite"?"Invitation created. Share the sign-in instructions below.":done==="cancel"?"Invitation cancelled.":done==="remove"?"Company membership removed.":"Dropshipping role updated."}</p>}
 <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(300px,36%)]">
 <div className="min-w-0 space-y-4">
 <Card title={"Members · "+team.team.length}>
 {team.team.map(m=><article key={m.user_id} className="break-words border-b border-slate-200 py-3 text-sm last:border-0">
   <strong>{m.name||m.email||"Team member"}{m.is_me?" · You":""}</strong>
   {m.name&&<p>{m.email}</p>}
   <p className="mt-1">Company · {humanise(roles.get(m.user_id)||"unknown")} / Dropshipping · {humanise(m.ds_role)}</p>
   {canEdit&&!m.is_me&&m.ds_role!=="owner"&&roles.has(m.user_id)&&roles.get(m.user_id)!=="owner"&&
   <details className="mt-2"><summary className="cursor-pointer font-semibold text-primary">Manage access</summary>
   <div className="mt-2 space-y-4"><TeamForm action={change.bind(null,"role",m.user_id)} submit="Update dropshipping role">
     <p className="mb-2">The company role stays unchanged.</p><Roles value={m.ds_role}/>
   </TeamForm>
   <details><summary className="cursor-pointer text-red-800">Remove from company</summary>
   <TeamForm action={change.bind(null,"remove",m.user_id)} submit="Confirm removal">
     <label className="mt-3 block"><input required type="checkbox" name="confirm"/> Remove this person’s access to the entire company, including orders and shared documents.</label>
   </TeamForm></details></div></details>}
 </article>)}
 </Card>
 {activity&&<Card title="Team activity"><p className="text-xs text-slate-600">Latest 50 membership and invitation events</p>
 {activity.error?<p role="alert">Activity unavailable. Please refresh.</p>:!activity.data?.length?<p className="mt-3 text-sm">No team changes recorded yet.</p>:activity.data.map((e,i)=><article key={i} className="break-words border-b py-3 text-sm last:border-0">
 <strong>{labels[e.action]} · {e.person}</strong>
 {e.access&&<p>{e.previous?humanise(e.previous)+" → ":""}{humanise(e.access)}</p>}
 <p className="text-xs text-slate-600">{e.actor} · {new Date(e.created_at).toUTCString()}</p></article>)}</Card>}
 </div>
 <div className="min-w-0 space-y-4">
 <Card title="Dropshipping permissions"><div className="space-y-2 text-sm">
 <p><strong>Unassigned</strong> gives no dropshipping role. Company permissions are managed separately above.</p>
 <p><strong>Support</strong> can view records, correct addresses and handle requests.</p>
 <p><strong>Manager</strong> also manages products, pricing, setup, branding, order payments and cancellations.</p>
 <p><strong>Owner</strong> has full dropshipping access and manages the team.</p>
 </div></Card>
 {canEdit&&<Card title="Invite an employee"><TeamForm action={change.bind(null,"invite","")} submit="Create invitation">
 <label className="block text-sm">Work email<input type="email" required maxLength={200} className={field+" mb-3"} name="email"/></label>
 <Roles/><label className="mt-3 block text-sm"><input type="checkbox" name="deliver" defaultChecked/> Email sign-in instructions to this employee</label><p className="mt-2 text-xs">New Support members join as company viewers. Managers join as buyers.</p>
 </TeamForm></Card>}
 {owner&&<Card title={"Pending invitations · "+team.invites.length}>
 <p className="text-xs">If the invitation email hasn’t arrived, ask the recipient to sign in with the invited email at <span className="break-all font-semibold">https://app.octopusb2b.com/account/invitations</span> and select Join this team.</p>
 {team.invites.map(i=><details key={i.id} className="mt-3 break-words border-t pt-3 text-sm"><summary className="cursor-pointer">{i.email} · {humanise(i.ds_role)}</summary>
 <p>Expires {formatDate(i.expires_at)}</p>
 {canEdit&&<TeamForm action={change.bind(null,"cancel",i.id)} submit="Cancel invitation"><input type="hidden" name="id" value={i.id}/></TeamForm>}</details>)}
 </Card>}
 </div></div></Shell>
}
