"use client";
export function Evidence({className}:{className:string}){
 return <input type="file" className={className} name="evidence" accept="image/jpeg,image/png,application/pdf" onChange={event=>{
  const el=event.currentTarget;
  el.setCustomValidity((el.files?.[0]?.size??0)>2097152?"Choose a file up to 2 MB or remove the attachment.":"");
  el.reportValidity();
 }}/>;
}
