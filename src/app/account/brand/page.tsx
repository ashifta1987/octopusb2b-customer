import {redirect} from "next/navigation";
export default async function BrandRedirect({searchParams}:{searchParams:Promise<{project?:string}>}){
 const {project}=await searchParams;
 redirect(project?"/brand?project="+encodeURIComponent(project):"/brand");
}