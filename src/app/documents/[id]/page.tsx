import {notFound,redirect} from "next/navigation";
import {getDocument} from "@/lib/issued-documents";
import {Shell} from "@/components/shell/Shell";
import {Card,PageHead,KV,formatDate} from "@/components/detail";
import {ButtonLink} from "@/components/catalogue/parts";
import {humanise,money} from "@/lib/status";
import {getUser} from "@/lib/viewer";
import {Print} from "./Print";
export default async function Document({params}:{params:Promise<{id:string}>}){
 const {id}=await params;
 if(!await getUser())redirect("/sign-in?next="+encodeURIComponent("/documents/"+id));
 const item=await getDocument(id);
 if(!item)notFound();
 const {doc,company}=item;
 return <Shell>
  <PageHead title={humanise(doc.doc_type)+" · "+(doc.number??"Document")} actions={<ButtonLink href="/documents">Documents</ButtonLink>}/>
  <Card title="Document summary">
    <KV rows={[["Company",company],["Reference",doc.number??"—"],["Issued",formatDate(doc.created_at)],["Status",humanise(doc.status)],["Due date",formatDate(doc.due_at)],["Total",money(doc.amount_cents,doc.currency)],["Paid",doc.amount_cents===null?"—":money(doc.paid_cents,doc.currency)]]}/>
    <p className="my-4 text-sm text-slate-600">This summary reflects the portal record. Use the original issued document for billing or customs.</p>
    <div className="no-print flex flex-wrap items-center gap-3 text-sm">
      {doc.pdf_path&&<a href={"/documents/"+doc.id+"/file"} download className="rounded-button bg-primary px-4 py-2 font-semibold text-white">Download original</a>}
      <Print/>
      <ButtonLink href={"/support/new?document="+encodeURIComponent(doc.number??id)}>Request an issued copy</ButtonLink>
    </div>
  </Card>
 </Shell>
}
