import type {SupabaseClient} from "@supabase/supabase-js";
import type {createClient} from "@/lib/supabase/client";

export type Kind = "personal" | "company" | "support";
export type Alert = {item:string;kind:Kind;title:string;body:string|null;link:string|null;service:string|null;created_at:string;read_at:string|null};
export type Prefs = Record<Kind|"deadline_email"|"review_email"|"escalation_email",boolean>;
export const defaults:Prefs = {personal:true,company:true,support:true,deadline_email:false,review_email:false,escalation_email:false};

// Local types for the portal migration until the shared schema is regenerated.
export function alerts(client:ReturnType<typeof createClient>){
  const db=client as unknown as SupabaseClient;
  return {
    feed:()=>db.from("portal_alerts"),
    prefs:()=>db.from("portal_alert_preferences").select("personal,company,support,deadline_email,review_email,escalation_email").maybeSingle<Prefs>(),
    save:(user_id:string,prefs:Prefs)=>db.from("portal_alert_preferences").upsert({user_id,...prefs}),
    read:(items:string[])=>db.rpc("portal_read_alerts",{items})
  };
}