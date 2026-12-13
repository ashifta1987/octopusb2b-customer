import {redirect} from "next/navigation";
export default async function Sample({searchParams}:{searchParams:Promise<{product?:string}>}) {
  const id=(await searchParams).product;
  redirect(id?"/support/new?sample="+encodeURIComponent(id):"/products");
}