export async function GET(req: Request) {
 const country=new URL(req.url).searchParams.get("country")??"";
 if (!/^[A-Z]{2}$/.test(country))return new Response(null,{status:400});
 try{
  const result=await fetch("https://hq.octopusb2b.com/api/v1/locations?country="+country,{next:{revalidate:86400},redirect:"error",signal:AbortSignal.timeout(15000)});
  if(result.ok)return Response.json(await result.json(),{headers:{"Cache-Control":"public, max-age=3600, s-maxage=86400"}});
 }catch{/* Typed city and region always remain available. */}
 return new Response(null,{status:503});
}
