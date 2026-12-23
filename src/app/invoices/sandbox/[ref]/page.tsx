import { notFound } from "next/navigation";
import { Shell } from "@/components/shell/Shell";
import { SignInState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { readTestInvoices, testInvoice } from "@/components/SandboxHistory";
import { SampleInvoice } from "@/components/catalogue/SampleInvoice";

export const dynamic="force-dynamic";
export default async function Invoice({params}:{params:Promise<{ref:string}>}){
  const {ref}=await params;
  if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(ref))notFound();
  if(!(await getViewer()).user)return <Shell><SignInState what="your test invoice" /></Shell>;
  const rows=await readTestInvoices(ref);
  if(!rows)return <Shell><p role="status">Unable to load this invoice. Please try again.</p></Shell>;
  if(!rows.length)notFound();
  return <Shell><SampleInvoice receipt={testInvoice(rows[0])}/></Shell>;
}
