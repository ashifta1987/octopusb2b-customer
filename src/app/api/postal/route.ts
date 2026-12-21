import { countries } from "../../verification/countries";

type Place = { city: string; state: string };
const clean = (s: unknown) => typeof s === "string" ? s.trim().slice(0,100) : "";

async function lookup(country: string, postal: string, india: boolean): Promise<Place[]> {
  const url = india ? "https://api.postalpincode.in/pincode/" + postal :
    "https://api.zippopotam.us/" + country.toLowerCase() + "/" + encodeURIComponent(country === "CA" ? postal.slice(0,3) : postal);
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(4500), redirect: "error", next: { revalidate: 86400 } });
    if (!res.ok) return [];
    const data = await res.json();
    if (india) {
      const offices = (Array.isArray(data) ? data[0] : data)?.PostOffice;
      if (!Array.isArray(offices)) return [];
      return offices.flatMap(o => [o.District, o.Name].map(city => ({ city: clean(city), state: clean(o.State) })));
    }
    return Array.isArray(data?.places) ? data.places.map((p: Record<string,unknown>) => ({
      city: clean(p["place name"]), state: clean(p.state),
    })) : [];
  } catch { return []; }
}

// Public postal directory. No account, street, registration or contact data is forwarded.
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const country = params.get("country")?.toUpperCase() ?? "";
  const code = params.get("code")?.trim().toUpperCase() ?? "";
  if (!countries.some(([c]) => c === country) || !/^[A-Z0-9][A-Z0-9 -]{1,11}$/.test(code)
    || (country === "CA" && !/^[A-Z]\d[A-Z](?:[ -]?\d[A-Z]\d)?$/.test(code))
    || (country === "IN" && !/^[1-9]\d{5}$/.test(code))) {
    return Response.json({ places: [] }, { status: 400 });
  }
  // Same public directory as the website. Forward only ISO country and code.
  try {
    const url = new URL("https://hq.octopusb2b.com/api/v1/postal");
    url.search = new URLSearchParams({country,code}).toString();
    const response=await fetch(url,{redirect:"error",signal:AbortSignal.timeout(6000),next:{revalidate:86400}});
    if(response.ok){
      const data=await response.json();
      if(Array.isArray(data?.places)&&data.places.length)
        return Response.json({places:data.places,area:!!data.area,source:data.source},{headers:{"Cache-Control":"public, s-maxage=86400"}});
    }
  } catch { /* Keep the existing independent providers as fallback. */ }
  const results = country === "IN" ? await Promise.all([lookup(country,code,true), lookup(country,code,false)]) :
    [await lookup(country,code,false)];
  const unique = new Map<string,Place>();
  for (const p of results.flat()) {
    if (!p.city || /^(na|n\/a|null)$/i.test(p.city)) continue;
    unique.set((p.city + "|" + p.state).toLowerCase(),p);
  }
  const places = [...unique.values()].slice(0,150).sort((a,b) => a.city.localeCompare(b.city,"en"));
  return Response.json({ places,area:["CA","GB","IE","MT","NL","AR","CN","CL"].includes(country) }, { headers: { "Cache-Control": places.length ? "public, s-maxage=86400" : "no-store" } });
}
