import type { Statement } from "./customer-workspace";
export function period(value:string,now=new Date()){
 const last=now.toISOString().slice(0,7);
 return /^[12]\d{3}-(0[1-9]|1[012])$/.test(value) && value<=last;
}
export function amount(n:bigint){
 const a=n<0?-n:n;
 return (n<0?"-":"") + String(a/100n)+"."+String(a%100n).padStart(2,"0");
}
export function statementLines(s:Statement){
 if(!/^[A-Z]{3}$/.test(s.currency)||!period(s.month))throw Error("Invalid period");
 let balance=BigInt(s.opening);
 const entries=new Set<string>();
 const rows=s.lines.map(line=>{
   const iso=new Date(line.date).toISOString();
   const debit=BigInt(line.debit), credit=BigInt(line.credit);
   if(entries.has(line.entry)||!/^\d+$/.test(line.entry)||iso.slice(0,7)!==s.month||debit<0n||credit<0n||(debit>0n&&credit>0n))throw Error("Invalid posting");
   entries.add(line.entry);
   balance+=credit-debit;
   return {date:iso,entry:line.entry,debit:amount(debit),credit:amount(credit),balance:amount(balance)};
 });
 if(balance!==BigInt(s.closing))throw Error("Balance mismatch");
 return rows;
}
export function statementCSV(s:Statement){
 const rows=statementLines(s);
 return [
   ["UTC date","Entry","Currency","Debit","Credit","Balance"],
   [s.month,"Opening",s.currency,"","",amount(BigInt(s.opening))],
   ...rows.map(r=>[r.date,r.entry,s.currency,r.debit,r.credit,r.balance]),
   [s.month,"Closing",s.currency,"","",amount(BigInt(s.closing))]
 ].map(row=>row.join(",")).join("\r\n")+"\r\n";
}
export const issuedStatuses=["issued","invoiced","paid","partial","partially_paid","sent","overdue"];
export function issued(status:string|null) {
 return issuedStatuses.includes(status?.trim().toLowerCase()??"");
}
