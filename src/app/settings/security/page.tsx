import {SecurityControls} from "@/components/SecurityControls";
import { Shell, preloadShell } from "@/components/shell/Shell";
import {PageHead,Card} from "@/components/detail";
import {ButtonLink} from "@/components/catalogue/parts";
import {getViewer} from "@/lib/viewer";
import {snapshot} from "@/lib/account-security";
import {redirect} from "next/navigation";
import { LoginTime } from "@/components/LoginTime";
export default async function Security(){
  preloadShell();
 const {user,supabase}=await getViewer();
 if(!user)redirect("/sign-in?next=/settings/security");
 const info=await snapshot(supabase);
 return <Shell><PageHead title="Account security" actions={<ButtonLink href="/settings">Settings</ButtonLink>}/>
 <div className="grid items-start gap-4 lg:grid-cols-2">
 <div className="min-w-0 space-y-4">
 <SecurityControls others={(info?.sessions.length??0)>1}/>
 <Card title="Security alerts"><p className="mb-3 text-sm">We alert you when you sign in from a new or unfamiliar browser. Clearing cookies, using private browsing or returning after 90 days can trigger another alert. If a sign-in looks unfamiliar, sign out other sessions and contact support.</p>
 <div className="flex flex-wrap gap-2"><ButtonLink href="/notifications?tab=all">Review notifications</ButtonLink><ButtonLink href="/support/new">Contact support</ButtonLink></div></Card></div>
 <div className="min-w-0 space-y-4">
 {!info?<p role="alert">Session details are unavailable. Sign in again to refresh your session.</p>:<>
 <Card title={"Active sessions · "+info.sessions.length}>
 <p className="text-xs text-slate-600">Sessions across your Octopus account. Times use your local time zone.</p>
 {info.sessions.map((s,i)=><div key={i} className="mt-2 border-t py-2 text-sm"><strong>{s.device}{s.current?" · This session":""}</strong><p>Started <LoginTime value={s.started}/></p>{s.refreshed && <p className="text-xs">Last refresh <LoginTime value={s.refreshed}/></p>}</div>)}</Card>
 <Card title="Login history"><p className="text-xs text-slate-600">Successful customer portal sign-ins from the last 90 days, starting when tracking was enabled.</p>
 {!info.history.length && <p className="mt-3 text-sm">Your next sign-in will appear here.</p>}
 {info.history.map((h,i)=><div key={i} className="mt-2 border-t py-2 text-sm"><strong>{h.device}{h.second_factor?" · Two-factor verified":""}</strong><p><LoginTime value={h.started}/></p></div>)}</Card>
 </>}</div></div></Shell>
}