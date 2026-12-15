import {redirect} from "next/navigation";
import {getUser} from "@/lib/viewer";
import {SecurityControls} from "@/components/SecurityControls";
export default async function VerifyAccount(){
 const user=await getUser();
 if(!user)redirect("/sign-in");
 if(!user.factors?.some(f=>f.status==="verified"))redirect("/octo");
 return <main className="customer-content mx-auto max-w-md px-4 py-16"><h1 className="mb-4 text-xl font-bold text-heading">OctopusB2B</h1><SecurityControls verify/></main>;
}