"use client";
import {useRef,useState,type FormEvent,type ReactNode} from "react";

export function ReviewForm({submit,children,label}:{submit:(form:FormData)=>Promise<string>;children:ReactNode;label:string}){
 const [error,setError]=useState("");
 const [pending,setPending]=useState(false);
 const lock=useRef(false);
 async function send(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(lock.current)return;
  const form=event.currentTarget;
  const values=new FormData(form);
  lock.current=true;
  setPending(true);
  setError("");
  try{
   const message=await submit(values);
   if(message)setError(message);
   else form.reset();
  }catch{
   setError("Could not confirm the result. Check the latest project status before retrying.");
  }finally{
   lock.current=false;
   setPending(false);
  }
 }
 return <form method="post" onSubmit={send} aria-busy={pending} className="min-w-0 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm sm:p-4">
  <fieldset disabled={pending} className="grid min-w-0 grid-cols-1 gap-3 [&_input]:min-w-0 [&_select]:min-w-0 [&_input]:text-base [&_select]:text-base [&_textarea]:text-base [&_label]:min-w-0">
   {children}
   {error&&<p role="alert" className="text-red-800">{error}</p>}
   <button type="submit" className="min-h-11 rounded-md bg-blue-900 px-4 py-2 font-semibold text-white disabled:opacity-60">{pending?"Saving…":label}</button>
  </fieldset>
 </form>
}
