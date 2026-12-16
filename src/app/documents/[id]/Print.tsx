"use client";
export function Print(){
 return <button type="button" className="rounded-button border border-line bg-white px-4 py-2 font-semibold text-primary" onClick={()=>window.print()}>Print or save summary as PDF</button>;
}
