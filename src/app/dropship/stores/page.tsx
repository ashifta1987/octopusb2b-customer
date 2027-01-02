import {notFound} from "next/navigation";
import {Shell} from "@/components/shell/Shell";
import {getViewer} from "@/lib/viewer";
import {savedStore} from "@/lib/builder-catalogue";
import {readDraft} from "@/lib/store-builder";
import {SignInState} from "@/components/states";
import {listProjects,websites,addresses} from "./actions";
import Portfolio from "./Portfolio";
export const dynamic="force-dynamic";
export default async function Stores({searchParams}:{searchParams:Promise<{start?:string;view?:string}>}){
 if(!(process.env.VERCEL_ENV === "preview" || process.env.VERCEL_ENV === "production"))notFound();
 const {user,supabase,orgIds}=await getViewer();
 if(!user)return <Shell><SignInState what="your stores"/></Shell>;
 const records=orgIds.length===1?await listProjects():null;
 if(!records)return <Shell><h1>My stores</h1><p>Private store setup requires a verified dropshipping owner with one organisation. Check your access or retry loading your stores.</p><a href="/dropship/store-builder?workspace=original">Open original workspace</a></Shell>;
 const {saved}=await savedStore(supabase);
 const old=readDraft(saved?.draft);
 return <Shell><Portfolio initialAddresses={await addresses()} published={await websites()} initial={records} startArchived={(await searchParams).view==="archived"} originalState={saved?.original_id?{id:saved.original_id,revision:saved.revision,archived:!!saved.is_archived,published:!!saved.published}:undefined} start={(await searchParams).start==="1"} legacy={saved?.revision?{name:old.name,country:old.country,headline:old.headline,prices:old.prices,ids:old.productIds,target:30,workspace:{design:old.design,studio:old.studio,profile:{email:old.email,returns:old.returns}},preset:old.design?.preset||"harbour",brief:"",postcode:""}:undefined}/></Shell>
}
