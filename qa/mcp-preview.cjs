// Local-only preview of the actual builder with no network, auth, secrets or remote writes.
const esbuild=require("esbuild"),fs=require("node:fs");
const app=`
import {createRoot} from "react-dom/client";
import Builder from "./src/app/dropship/connected-sites/build/Builder";
import {validateSelection} from "./src/lib/mcp-pricing";
const sample=[
 ["Dish Soap Dispenser","Kitchen",800,50,250],
 ["Pet Hair Remover","Pet care",465,35,210],
 ["Mist Humidifier","Home",1190,65,330],
 ["Braided USB Cable","Accessories",260,20,165],
 ["Travel Bottle","Travel",700,50,null]
];
function products({country}){
 return sample.map(([title,category,goodsCents,handlingCents,delivery],i)=>({
   id:"sample-"+i,title,category,goodsCents,handlingCents,
   delivery: delivery==null?null:delivery+(country==="GB"?0:country==="AE"?45:95),image:null
 }));
}
async function create(plan){
 if(!plan.consent||!validateSelection(products(plan),plan.selected))return {error:"Review your selection."};
 return {id:"demo",handle:plan.request,count:plan.selected.length};
}
createRoot(document.querySelector("#preview")).render(<Builder preview loadAction={async m=>products(m)} createAction={create}/>);
`;
const result=esbuild.buildSync({
 stdin:{contents:app,resolveDir:process.cwd(),loader:"tsx"},jsx:"automatic",bundle:true,
 define:{"process.env.NODE_ENV":'"production"'},write:false,minify:true,
 outdir:"offline",loader:{".webp":"dataurl",".module.css":"local-css"},tsconfig:"tsconfig.json"
});
const get=ext=>result.outputFiles.find(x=>x.path.endsWith(ext)).text;
const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data:; base-uri \'none\'; form-action \'none\'"><title>OctopusB2B · MCP AI Store Builder</title><style>body{margin:0;background:#f5f7fb;padding:12px clamp(12px,3vw,32px)}'+get(".css")+'</style></head><body><div id="preview"></div><script>'+get(".js").replace(/<\\?\/script/gi,"<\\/script")+'</script></body></html>';
fs.writeFileSync(process.argv[2]||"MCP-Store-Builder.html",html);
