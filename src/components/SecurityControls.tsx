"use client";
import { recordBrowser } from "@/lib/record-browser";
import {useState,useEffect} from "react";
import {createClient} from "@/lib/supabase/client";
import {workspace} from "@/lib/customer-workspace";
import {destination} from "@/lib/account-security";

const button="rounded-md bg-blue-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50";
export function SecurityControls({verify=false,others=false}:{verify?:boolean;others?:boolean}){
  const [factors,setFactors]=useState<{id:string;name:string}[]|null>(null);
  const [factor,setFactor]=useState("");
  const [setup,setSetup]=useState<{id:string;secret:string}|null>(null);
  const [mode,setMode]=useState(verify?"verify":"");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  useEffect(()=>{
    let live=true;
    const load=async()=>{
      const {data,error}=await createClient().auth.mfa.listFactors();
      if(!live)return;
      if(error){setError("Couldn’t load verification methods. Reload or sign in again.");return}
      const list=data.totp.filter(f=>f.status==="verified").map((f,i)=>({id:f.id,name:f.friendly_name||"Authenticator "+(i+1)}));
      setFactors(list);
      setFactor(list[0]?.id??"");
    };
    void load().catch(()=>setError("Couldn’t load authenticators. Please reload."));
    return ()=>{live=false};
  },[]);
  async function run(action:string,code=""){
    if(busy)return;
    setBusy(true);setError("");
    const client=createClient();
    const {auth}=client;
    try{
      if(action==="logout"||action==="others"){
        const {error}=await auth.signOut({scope:action==="others"?"others":"local"});
        if(error)throw error;
        window.location.replace(action==="others"?"/settings/security":"/sign-in");
        return;
      }
      if(action==="setup"){
        const {data,error}=await auth.mfa.enroll({factorType:"totp",friendlyName:"Octopus "+Date.now(),issuer:"OctopusB2B"});
        if(error){setError("Couldn’t start setup. Sign in again and retry, or contact support.");return}
        setSetup({id:data.id,secret:data.totp.secret});setMode("setup");return;
      }
      if(action==="cancel"){
        if(setup)await auth.mfa.unenroll({factorId:setup.id});
        setSetup(null);setMode("");return;
      }
      const factorId=setup?.id??factor;
      const {error}=await auth.mfa.challengeAndVerify({factorId,code});
      if(error){setError("Verification failed. Use a fresh six-digit code and try again.");return}
      if(action==="verify"){
        const saved=await recordBrowser();
        if(!saved){setError("Couldn’t confirm your session. Please sign in again.");return}
        const pending=await workspace(client,"invitations");
        if(pending.data?.length){window.location.replace("/account/invitations");return;}
        window.location.replace(destination(new URLSearchParams(window.location.search).get("next")));return;
      }
      if(action==="remove"){
        const result=await auth.mfa.unenroll({factorId});
        if(result.error)throw result.error;
        await auth.refreshSession();
      }
      window.location.replace("/settings/security");
    }catch{setError("Couldn’t confirm the change. Reload to check your account before retrying.")}
    finally{setBusy(false)}
  }
  return <section className="space-y-3 rounded-md border border-blue-100 bg-white p-4 text-sm">
    <h2 className="font-bold text-heading">{verify?"Verify your sign-in":"Two-factor authentication"}</h2>
    {factors===null && !error && <p>Checking authenticators…</p>}
    {factors && !verify && <p>{factors.length?"Authenticator enabled":"Add a code from an authenticator app after signing in. This applies to the shared Octopus account."}</p>}
    {factors && !mode && <button disabled={busy} className={button} onClick={()=>factors.length?setMode("remove"):run("setup")}>{factors.length?"Remove an authenticator":"Set up authenticator"}</button>}
    {setup && <div className="space-y-2"><p>In your authenticator, add a time-based account using this private setup key. Keep it secret.</p>
      <code className="block break-all rounded bg-blue-50 p-3">{setup.secret}</code>
      <p>Verification activates the factor and may sign out your other devices. Keep access to this authenticator.</p></div>}
    {mode==="remove" && <p>Confirm removal with a current code. Removing your last authenticator turns off two-factor verification.</p>}
    {mode==="verify" && factors?.length===0 && <p>No supported authenticator found. Sign out and contact support if you cannot access your account.</p>}
    {(setup || ((mode==="verify"||mode==="remove") && !!factors?.length)) && <form className="space-y-3" onSubmit={e=>{e.preventDefault();void run(mode,String(new FormData(e.currentTarget).get("code")))}}>
      {!setup && factors && factors.length>1 && <select aria-label="Authenticator" value={factor} onChange={e=>setFactor(e.target.value)}>{factors.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select>}
      <label className="block">Six-digit authenticator code<input className="mt-1 block w-full max-w-xs rounded border border-blue-200 p-2" required autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} name="code"/></label>
      <button className={button} disabled={busy}>{mode==="remove"?"Verify and remove":setup?"Verify and enable":"Verify"}</button>
    </form>}
    {others && !mode && <div className="border-t pt-3"><button disabled={busy} onClick={()=>setMode("others")} className="font-semibold text-primary">Sign out other sessions</button></div>}
    {mode==="others" && <><p>This signs out other sessions across your Octopus account. Existing access tokens can remain valid until expiry.</p><button disabled={busy} className={button} onClick={()=>run("others")}>Confirm sign-out</button></>}
    {mode && !verify && <button disabled={busy} className="ml-2 text-primary" onClick={()=>run("cancel")}>Cancel</button>}
    {verify && <button disabled={busy} onClick={()=>run("logout")} className="text-primary">Sign out of this device</button>}
    {error && <p role="alert" className="text-red-800">{error}</p>}
  </section>
}
