import { Shell,preloadShell } from "@/components/shell/Shell";
import { getViewer } from "@/lib/viewer";
import { Board,type Summary } from "./Board";
export const dynamic="force-dynamic";
export const metadata={title:"Performance · Octopus B2B"};
export default async function Performance(){
  preloadShell();
  const {user,supabase}=await getViewer();
  const summary=user?await (supabase as unknown as {rpc:(name:string)=>Promise<{data:Summary|null;error:unknown}>}).rpc("portal_quality_summary"):null;
  return <Shell><Board signed={!!user} summary={summary?.data??null} unavailable={!!summary?.error}/></Shell>;
}
