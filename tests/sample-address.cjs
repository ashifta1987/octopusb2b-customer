const {test} = require("node:test");
const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const ts = require("typescript");

function load(file, imports = {}, browser) {
  const code = ts.transpileModule(readFileSync("src/" + file, "utf8"), {
    fileName: file, compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX},
  }).outputText;
  const mod = {};
  new Function("exports", "require", "fetch", "window", code)(mod, key => imports[key], () => assert.fail("Unexpected network request"), browser);
  return mod;
}

test("sandbox checkout requires a shipping address before card review and keeps test details out of the payment basket", async () => {
  // Mount with a valid carried quote, without a browser, payment SDK or network.
  const quote = {quoteId:"fixture", country:"BR", postcode:"04567-000", variant:{id:"variant"}, qty:2,
    goods:40, processing:40, sampleFee:200, options:[{serviceCode:"test", shipping:1701, subtotal:1981, vat:0, total:1981}]};
  const state = [];
  let cursor = 0;
  let updated;
  const {SampleCheckout} = load("components/catalogue/SampleCheckout.tsx", {
    react: {
      useState(initial) {
        const i = cursor++;
        if (i === state.length) state.push(initial);
        return [state[i], value => { state[i] = value; }];
      },
      useRef: current => ({current}), useMemo: factory => factory(),
      useEffect(effect) { if (cursor++ === state.length) { state.push(null); effect(); } },
    },
    "react/jsx-runtime": require("react/jsx-runtime"),
    "next/link":{default:"link"},
    "@/lib/postal-memory":load("lib/postal-memory.ts"),
    "@/components/Delivery": {DeliveryCard:"delivery",DeliverySummary:"summary"},
    "@/lib/delivery":load("lib/delivery.ts",{
      "./shipping-parcel":load("lib/shipping-parcel.ts"),
      "@/app/verification/phone":load("app/verification/phone.ts",{"libphonenumber-js":require("libphonenumber-js")})
    }),
    "@/lib/sample-mode": {sampleSandboxOnly:true},
    "@/lib/sample-route": {checkoutReturn: () => "/"},
    "@/lib/shipping-parcel": load("lib/shipping-parcel.ts"),
    "@/lib/sample-quote-handoff": {...load("lib/sample-quote-handoff.ts"), takePrice: () => quote},
    "@/lib/duty-terms": {dutyLabel: () => ({}), DUTY_CHIP:{}},
    "@/components/country": {Flag:"flag", CountryField:"country-field"},
    "@/app/verification/countries": load("app/verification/countries.ts"),
    "./SampleDemoCard": {SampleDemoCard:"test-card"},
  }, {
    location: {href:"https://example.invalid/checkout?qty=2&variant=variant&country=BR&postcode=12345&service=TEST"},
    history: {replaceState: (_state, _title, url) => { updated = url; }},
  });
  const walk = node => Array.isArray(node) ? node.flatMap(walk) : node?.props ? [node,...walk(node.props.children)] : [];
  const render = () => {
    cursor = 0;
    return walk(SampleCheckout({sandbox:true, scope:"fixture", productId:"product", country:"BR", countryLabel:"Brazil",
      postcode:"04567-000", variant:"variant", qty:2, service:"test", book:{entries:[],name:"",phone:""}, wallet:{available:null}}));
  };
  const next = () => render().find(n => n.type === "button" && String(n.props.children).includes("Continue to Airwallex"));
  const jump=()=>render().find(n=>n.props.className==="checkout-jump").props.children[0].props.href;
  const delivery=()=>render().find(n=>n.type==="delivery").props;
  const enter=changes=>delivery().change({...delivery().a,...changes});
  render();
  await Promise.resolve();
  assert.ok(render().some(n => n.type === "input" && n.props.checked));
  assert.equal(next().props.disabled,true);
  assert.equal(jump(),"#delivery-address");
  enter({name:"Test Recipient",phone:"+5511987654321",line1:"Example Street",city:"Test City"});
  assert.equal(next().props.disabled,true);
  delivery().confirm(true);
  assert.equal(next().props.disabled,false);
  assert.equal(jump(),"#checkout-summary");
  next().props.onClick();
  const card = render().find(n => n.type === "test-card");
  assert.deepEqual(Object.keys(card.props.basket).sort(), ["attempt","country","postcode","qty","quoteId","service","total","variant"]);
  assert.doesNotMatch(JSON.stringify(card.props), /Test Recipient|Example Street|Test City|987654321/);
  enter({line1:"Changed Street"});
  assert.equal(jump(),"#delivery-address");
  assert.equal(next().props.disabled,true);
  delivery().confirm(true);
  assert.equal(next().props.disabled,false);
  enter({postalCode:"04567-001"});
  assert.equal(next().props.disabled,true);
  assert.ok(!render().some(n => n.type === "input" && n.props.checked));
});

test("saved delivery is scoped to the user’s one account and matching destination", async () => {
  const {personalDelivery} = load("lib/personal-delivery.ts");
  const d = {company:"Test Person", phone:"+919999999999", address:"Test Street", city:"Test City", state:"Kerala", country:"IN", postal:"680001"};
  const db = {rpc:async (name,args) => {
    assert.equal(name,"my_personal_delivery");
    assert.deepEqual(args,{p_org:"one"});
    return {data:d,error:null};
  }};
  assert.equal(await personalDelivery(db,["one","two"]),null);
  assert.equal(await personalDelivery(db,["one"]),d);
  assert.equal(await personalDelivery({rpc:async()=>({error:true,data:d})},["one"]),null);
});

test("website delivery destination takes precedence over a different saved postcode", () => {
  const {initialDelivery} = load("lib/delivery.ts");
  const saved = {name:"Buyer",phone:"",country:"GB",city:"Manchester",postalCode:"M1 1AE",line1:"1 Test Street"};
  for (const personal of [true,false]) {
    const book={entries:[saved],personal,name:"Buyer",phone:""};
    assert.equal(initialDelivery(book,"GB"),saved);
    assert.equal(initialDelivery(book,"GB","m11ae"),saved);
    const changed=initialDelivery(book,"GB","SW1A 1AA");
    assert.equal(changed.postalCode,"SW1A 1AA");
    assert.equal(changed.line1,"");
    assert.equal(changed.city,"");
  }
});

test("website sign-in describes the task and only links back with validated selection details", () => {
  const {entryContext} = load("app/sign-in/entry.ts", {
    "../../lib/sample-route":load("lib/sample-route.ts"),
    "../../lib/guest-website":load("lib/guest-website.ts"),
  });
  const product="11111111-1111-4111-8111-111111111111", variant="22222222-2222-4222-8222-222222222222";
  const sample="/dropshipping/"+product+"/sample/checkout?variant="+variant+"&country=gb&qty=";
  const extra="&price=123&token=private&postcode=M11AE&notes=private&title=private&service=OCT-A0";
  const entry=entryContext(sample+"2"+extra);
  assert.equal(entry.detail,"2 samples · Ship to GB");
  const back=new URL(entry.back);
  assert.equal(back.origin,"https://www.hostoctopus.com");
  assert.equal(back.pathname,"/catalogue/dropshipping/"+product);
  assert.deepEqual(Object.fromEntries(back.searchParams),{country:"GB",qty:"2",variant});
  assert.equal(entryContext(sample+"99").detail,"");
  assert.equal(entryContext("/rfq?qty=500&country=AE"+extra).detail,"Qty 500 · Ship to AE");
  assert.doesNotMatch(JSON.stringify(entryContext("/rfq?qty=0&country=bad"+extra)), /private|123|M11AE/);
  assert.equal(entryContext("/cart").kind,"sourcing");
  assert.equal(entryContext("/sample?product="+product).title,"Request a sample");
  assert.equal(entryContext("/support/new?sample="+product).kind,"sourcing");
  assert.equal(entryContext("/dropshipping/"+product+"?access=trade").kind,"dropshipping");
  assert.equal(entryContext("/turnkey-projects/new?project_id=1-robotic-cafe").back,"https://www.hostoctopus.com/catalogue/turnkey/1-robotic-cafe");
  assert.equal(entryContext("/turnkey-projects/new?project_id=../foo").back,"https://www.hostoctopus.com/catalogue/turnkey");
  assert.equal(entryContext("/turnkey-projects/new").kind,"turnkey");
  for (const value of ["//external.invalid/rfq","/account","/rfq/../","https://external.invalid/rfq",null,["/rfq"]]) {
    assert.equal(entryContext(value),null);
  }
});

test("sourcing samples keep the product reference and attachment without showing issue triage", async () => {
  const {renderToStaticMarkup}=require("react-dom/server");
  const React=require("react");
  const wrap=({children})=>children;
  const {default:page}=load("app/support/new/page.tsx",{
    "react/jsx-runtime":require("react/jsx-runtime"),
    "@/components/shell/Shell":{Shell:wrap},
    "@/components/detail":{PageHead:({title})=>title,Breadcrumb:()=>null,Card:wrap,TwoCol:wrap},
    "@/components/states":{gateState:()=>null},
    "@/components/forms":{Field:({label,children})=>React.createElement("label",null,label,children)},
    "@/components/catalogue/parts":{firstParam:v=>v,ButtonLink:wrap},
    "@/components/catalogue/ProductSummary":{ProductSummary:({title})=>title},
    "@/lib/product-previews":{requestPreview:async (_,id)=>id?{title:"Test speaker"}:null},
    "@/lib/viewer":{getViewer:async()=>({user:{},orgIds:["test"]})},
    "@/lib/tickets":load("lib/tickets.ts"),
    "../SupportForm":{SupportForm:({children,submit})=>React.createElement("form",null,children,submit)},
    "../actions":{openTicket:()=>assert.fail("No submission expected")},
  });
  const render=async params=>renderToStaticMarkup(await page({searchParams:Promise.resolve(params)}));
  const sample=await render({sample:"test-product"});
  assert.match(sample,/Request a sample/);
  assert.match(sample,/Test speaker/);
  assert.match(sample,/name="category" value="sourcing"/);
  assert.match(sample,/name="priority" value="normal"/);
  assert.match(sample,/Product ID: test-product/);
  assert.match(sample,/name="attachment"/);
  assert.match(sample,/Send sample request/);
  assert.doesNotMatch(sample,/What happened|How urgent|New ticket/);
  const normal=await render({});
  assert.match(normal,/What happened/);
  assert.match(normal,/How urgent/);
  assert.match(normal,/New ticket/);
});
