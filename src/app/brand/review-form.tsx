"use client";
import {useActionState,type ReactNode} from "react";

export function ReviewForm({submit,children,label}:{submit:(form:FormData)=>Promise<string>;children:ReactNode;label:string}){
 const [error,action,pending]=useActionState(async (_:string,data:FormData)=>submit(data),"");
 return <form action={action} className="grid gap-3 rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm">
  {children}
  {error&&<p role="alert" className="text-red-800">{error}</p>}
  <button disabled={pending} className="rounded-md bg-blue-900 px-4 py-2 font-semibold text-white disabled:opacity-60">{pending?"Saving…":label}</button>
 </form>
}
