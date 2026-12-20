"use server";

import { workspace } from "@/lib/customer-workspace";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { rpc } from "@/lib/rpc";
import type { FormState } from "@/components/forms";

/**
 * Company details — BRIEF §3b complete_onboarding. Writes the profile; if the
 * user has no organisation it creates one, makes them owner and opens the
 * wallet and receivable accounts. Called by a user who already has one, it
 * updates that one, which is how the account name is edited.
 *
 * Only the name and the account name are required. Country, phone and
 * business type are wanted before the first order, because they go on the
 * invoice and the customs paperwork, but they do not stand between anyone and
 * the app. A field left blank keeps whatever is already stored rather than
 * clearing it: complete_onboarding overwrites country and business_type with
 * whatever it is handed.
 */
export async function completeOnboarding(_prev: FormState, form: FormData): Promise<FormState> {
  const get = (k: string, max = 200) => String(form.get(k) ?? "").trim().slice(0, max);
  const v = {
    p_full_name: get("full_name"),
    p_company: get("company"),
    p_country: get("country"),
    p_phone: get("phone", 40),
    p_business_type: get("business_type", 60),
    p_account_type: get("account_type", 20) === "individual" ? "individual" : "company",
    city: get("city", 120),
  };
  if (!v.p_full_name) return { ok: false, message: "Add your full name." };
  if (!v.p_company) return { ok: false, message: "Add the name this account goes by." };
  // The values already in the database (BRIEF §3c). Nothing else is sent.
  if (v.p_business_type && !["Manufacturer", "Retailer / e-commerce", "Owner / director"].includes(v.p_business_type)) {
    return { ok: false, message: "Choose the kind of business." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sign in first." };

  const memberships=await rpc(supabase,"my_org_ids");
  if(memberships.error || (memberships.data?.length??0)>1)return {ok:false,message:"Company details require one active company."};
  if(!memberships.data?.length){
    const invitations=await workspace(supabase,"invitations");
    if(invitations.error || invitations.data?.length)return {ok:false,message:"Check your invitations before opening a separate company."};
  }
  // What is stored now, so a blank field keeps it instead of wiping it.
  const [me, orgs] = await Promise.all([
    supabase.from("profiles").select("phone, country").eq("id", user.id).maybeSingle<{ phone: string | null; country: string | null }>(),
    supabase.from("organizations").select("country, business_type").eq("id",memberships.data?.[0]??"00000000-0000-0000-0000-000000000000").maybeSingle<{ country: string | null; business_type: string | null }>(),
  ]);

  const { error } = await rpc(supabase, "complete_onboarding", {
    p_full_name: v.p_full_name,
    p_company: v.p_company,
    p_country: v.p_country || orgs.data?.country || me.data?.country || null,
    p_phone: v.p_phone || me.data?.phone || null,
    p_business_type: v.p_business_type || orgs.data?.business_type || null,
    p_account_type: v.p_account_type,
    ...(v.city ? { p_city: v.city } : {}),
  } as never);
  if (error) {
    console.error("[onboarding] complete_onboarding failed:", error.message);
    return { ok: false, message: "We could not save those details just now. Nothing was changed — try again." };
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Account details saved. Continue to Verification to review your KYC status." };
}

export async function saveProfile(_:FormState,form:FormData):Promise<FormState>{
 const supabase=await createClient();
 const {data}=await workspace(supabase,"profile",{name:String(form.get("full_name")??"").trim(),phone:String(form.get("phone")??"").trim()});
 if(!data?.ok)return {ok:false,message:"Check your name and phone, then try again."};
 revalidatePath("/","layout");
 return {ok:true,message:"Your profile has been saved."};
}
