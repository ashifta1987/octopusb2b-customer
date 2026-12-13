"use client";
import { useActionState, startTransition } from "react";
import type {FormState} from "@/components/forms";

export function SupportForm({children,action,submit}:{
  children:React.ReactNode;
  action:(state:FormState,form:FormData)=>Promise<FormState>;
  submit:string;
}) {
  const [state,send,pending]=useActionState(action,null);
  return <form action={send} onSubmit={e=>{
    e.preventDefault();
    if(pending)return;
    const data=new FormData(e.currentTarget);
    startTransition(()=>send(data));
  }}>
    <fieldset disabled={pending} className="min-w-0">{children}</fieldset>
    {state && <p role="alert" className="mt-2 text-sm text-red-800">{state.message}</p>}
    <button disabled={pending} className="mt-3 rounded-button bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{pending?"Sending…":submit}</button>
  </form>;
}