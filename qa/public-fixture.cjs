// Loopback-only anonymous catalogue for the PR browser suite.
const handle = require("./storefront-cases.json")[0].path.split("/").pop();
const shop = {
  name: "Cove", theme: "sea", country: "GB", email: "store@example.invalid",
  returns: "Contact the shop with your reference.", checkoutEnabled: false,
  products: [
    {index: 1, title: "Soap tray", category: "Kitchen", priceCents: 2599, available: true},
    {index: 2, title: "Cable", category: "Tech", priceCents: 1499, available: false},
  ],
};
require("node:http").createServer(async (req,res)=>{
  if(req.method==="POST" && req.url.split("?")[0]==="/rest/v1/rpc/ds_theme_public"){
    res.setHeader("Content-Type","application/json");
    return res.end(JSON.stringify({id:"linen",base:"linen",name:"Linen",paper:"#f4efe5",accent:"#705336",font:"serif",mark:"",logo:""}));
  }
  if(req.method==="POST" && req.url.split("?")[0]==="/rest/v1/rpc/ds_site_feed"){
    let body="";
    for await(const chunk of req) body+=chunk;
    res.setHeader("Content-Type","application/json");
    const fixture={...shop,products:[{id:"abc",title:"Soap tray",available:true,priceCents:2342,goodsCents:800},
      {id:"hidden",title:"Hidden",visible:false}]};
    res.end(JSON.stringify(JSON.parse(body).p_handle==="11111111-1111-4111-8111-111111111111"?fixture:null));
    return;
  }
  if(req.method==="POST" && req.url.split("?")[0]==="/rest/v1/rpc/ds_hosted_store_public"){
    let body="";
    for await(const chunk of req) body+=chunk;
    res.setHeader("Content-Type","application/json");
    try {
      res.end(JSON.stringify(JSON.parse(body).p_handle===handle ? shop : null));
    } catch {
      res.writeHead(400).end("null");
    }
    return;
  }
  res.writeHead(200,{"Content-Type":"application/json","Content-Range":"*/0"});
  res.end("[]");
}).listen(54321,"127.0.0.1");
