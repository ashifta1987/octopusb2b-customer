import {getDocument} from "@/lib/issued-documents";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex","Content-Security-Policy":"sandbox"};
function missing(){return new Response("File unavailable. Open Documents to request an issued copy.",{status:404,headers})}
export async function GET(_:Request,{params}:{params:Promise<{id:string}>}){
 const {id}=await params;
 const record=await getDocument(id);
 if(!record?.doc.pdf_path)return missing();
 const path=record.doc.pdf_path;
 if(path.startsWith("/")||path.split("/").some(x=>x==="."||x==="..")||path.includes("\\"))return missing();
 const {data:file,error}=await record.supabase.storage.from("documents").download(path);
 if(error||!file)return missing();
 const bytes=new Uint8Array(await file.slice(0,12).arrayBuffer());
 const matches=(...prefix:number[])=>prefix.every((n,i)=>bytes[i]===n);
 const type=matches(37,80,68,70,45)?"pdf":matches(255,216,255)?"jpeg":matches(137,80,78,71,13,10,26,10)?"png":matches(82,73,70,70)&&String.fromCharCode(...bytes.slice(8,12))==="WEBP"?"webp":null;
 if(!type)return missing();
 const name=(record.doc.number||id).replace(/[^A-Za-z0-9_-]/g,"_").slice(0,100);
 return new Response(file,{headers:{...headers,"Content-Type":type==="pdf"?"application/pdf":"image/"+type,"Content-Disposition":'attachment; filename="'+name+'.'+type+'"'}});
}
