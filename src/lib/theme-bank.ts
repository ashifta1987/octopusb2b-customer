import {themes,ink,type Preset} from "./store-design.ts";

export type Theme={id:string;base:string;name:string;paper:string;accent:string;font:Preset["font"];mark:string;logo:string};
export type Sample={title:string;category?:string;image?:string|null;priceCents?:number|null};
export const fonts=["sans","serif","mono","display"] as const;
export const bank:Theme[]=themes.map(({id,name,paper,accent,font})=>({id,base:id,name,paper,accent,font,mark:"",logo:""}));
// Keep test pricing separate from the saved eight-field design and product prices.
export const juniperPriceCents=0;
export const juniper:Theme={id:"juniper",base:"cobalt",name:"Juniper",paper:"#faf9f5",accent:"#a34b2b",font:"sans",mark:"",logo:""};
export const preset=(t:Theme)=>themes.find(p=>p.id===t.base)!;
export const forStyle=(style:string)=>bank.find(t=>t.id===({Minimal:"cobalt",Editorial:"linen",Colourful:"kiosk",Classic:"harbour"} as Record<string,string>)[style])||bank[0];
export function validTheme(input:unknown):input is Theme{
 const t=input as Theme;
 return !!t && typeof t==="object" && Object.keys(t).length===8 &&
 [t.id,t.base,t.name,t.paper,t.accent,t.font,t.mark,t.logo].every(s=>typeof s==="string") &&
 /^[a-z][a-z0-9-]{0,39}$/.test(t.id)&&!!preset(t)&&/^[A-Za-z0-9][A-Za-z0-9 -]{0,31}$/.test(t.name)
 &&[t.paper,t.accent].every(s=>/^#[0-9a-fA-F]{6}$/.test(s))&&fonts.includes(t.font)
 &&/^[\p{L}\p{N} &.-]{0,6}$/u.test(t.mark)&&(!t.logo||(t.logo.length<65000&&/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+=*$/.test(t.logo)));
}
export const layouts={
 split:"Split the opening evenly between a short headline and a product photograph.",
 folio:"Lead with an editorial masthead and a wide landscape photograph above a caption.",
 arch:"Frame the leading product in a tall arch beside the collection title.",
 poster:"Set a bold poster headline on the accent colour alongside a cutout product.",
 stack:"Centre the masthead over a stack of alternating product stories.",
 spotlight:"Spotlight a single product inside a circular pool of colour.",
 cover:"Use full-width cover photography with a solid caption panel.",
 rail:"Place a vertical category rail beside the collection. Collapse it into a mobile filter.",
 offset:"Stagger text and image panels with an offset accent backing.",
 index:"Use a compact numbered product index with inline prices and thumbnail images."
};
export function themePrompt(t:Theme,link:string){
 const p=preset(t);
 return [
 "## Theme Bank · "+t.name+" / "+p.mood,
 "Apply this visual direction after approval. For a redesign keep all working features, catalogue IDs, connection, pricing, URLs and cart state. Never enable payments or order submission.",
 t.id==="juniper"?"Home · Juniper chat-style shop with a central product search box, collection sidebar that folds into a mobile menu, light and dark modes, Browse all, Lowest price and Compare two. Search only the connected catalogue and compare actual retail prices. Include a shopping bag.":"Home · "+layouts[p.layout]+" Use "+p.art+" detailing and a navigation bar with search and bag.",
 "Palette · "+t.paper+" background with "+ink(t.paper)+" text. Use "+t.accent+" actions with "+ink(t.accent)+" labels. Use "+t.font+" headings and legible sans-serif body type. Keep a visible focus ring.",
 "Brand · "+(t.logo?"Fetch the supplied PNG server-side at "+link.replace('/mcp/','/logo/')+" and use a local copy. ":"")+(t.mark?"Use this literal monogram as fallback "+JSON.stringify(t.mark):"Use the store name as wordmark."),
 "Collection · "+p.columns+" columns on desktop, two or one on phones. Use "+p.frame+" controls and consistently cropped product photos. Product pages pair a gallery with a sticky purchase panel that stacks on mobile.",
 "Cart and demo checkout · Use the same typography and buttons, a slide-in bag and a two-column review that collapses on mobile. Keep totals legible. Use 160ms transitions, respect reduced motion and test keyboard navigation."
 ].join("\n");
}

// On-device multinomial naive Bayes classifier. Each training row is a product family.
// Score using character trigrams to accommodate plurals and partial matches.
const examples:Record<Preset["mood"],string>={
 Home:"home kitchen household cookware soap dispenser dish tray herb mill food bottle towel furniture storage humidifier utensils",
 Tech:"electronics phone smartphone laptop accessory USB cable charger adapter computer gadget wireless speaker power",
 Beauty:"beauty skincare makeup hair cosmetics perfume bath skin facial brush nail serum",
 Sport:"sports fitness gym yoga training running cycling outdoor active exercise ball shoes",
 Boutique:"fashion women clothes clothing apparel dress bag jewellery jewelry handbag watch leather sunglasses",
 Organic:"natural organic garden eco bamboo wellness plant tea sustainable pet animal dog cat",
 Coastal:"beach holiday pool travel luggage swim sea picnic camping vacation nautical",
 Dark:"gaming luxury automotive car motorcycle tools lighting led premium audio headphones",
 Bold:"kids toys children baby games colourful gift party stationery school fun",
 Minimal:"office desk organizer modern accessories decor minimalist simple everyday essentials"
};
function grams(s:string){
 return s.toLowerCase().split(/[^a-z0-9]+/).flatMap(w=>Array.from({length:w.length},(_,i)=>(" "+w+" ").slice(i,i+3)));
}
const vocab=new Set(grams(Object.values(examples).join(" ")));
const model=Object.entries(examples).map(([mood,text])=>{
 const tokens=grams(text);
 const scores=new Map([...vocab].map(g=>[g,Math.log((1+tokens.filter(v=>v===g).length)/(tokens.length+vocab.size))]));
 return {mood,scores};
});
export function suggest(items:Sample[]){
 const words=grams(items.slice(0,80).map(i=>[i.category,i.category,i.title].join(" ")).join(" ")).filter(g=>vocab.has(g));
 return words.length?model.map(({mood,scores})=>({mood,value:words.reduce((v,w)=>v+scores.get(w)!,0)})).sort((a,b)=>b.value-a.value)[0].mood:"Minimal";
}
