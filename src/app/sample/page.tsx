import {Shell} from "@/components/shell/Shell";
import {PageHead,Card} from "@/components/detail";
import {ButtonLink} from "@/components/catalogue/parts";
import {redirect} from "next/navigation";
export default async function Sample({searchParams}:{searchParams:Promise<{product?:string}>}) {
  const id=(await searchParams).product;
  if(id)redirect("/support/new?sample="+encodeURIComponent(id));
  return <Shell>
    <PageHead title="Samples" actions={<ButtonLink href="/requests?path=sample" primary>Track sample requests</ButtonLink>}/>
    <div className="grid gap-4 sm:grid-cols-2">
      <Card title="Sourcing samples"><p className="mb-4 text-sm">Choose a product to request sample pricing and delivery before committing to a bulk order.</p><ButtonLink href="/products" primary>Browse products</ButtonLink></Card>
      <Card title="Dropshipping samples"><p className="mb-4 text-sm">Select an item and variant to check sample options and shipping to your market.</p><ButtonLink href="/dropship-catalogue" primary>Open dropship catalogue</ButtonLink></Card>
    </div>
  </Shell>;
}
