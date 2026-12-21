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
  const quote = {quoteId:"fixture", country:"BR", postcode:null, variant:{id:"variant"}, qty:2,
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
    "next/link": {default:"a"},
    "react/jsx-runtime": require("react/jsx-runtime"),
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
      postcode:"", variant:"variant", qty:2, service:"test", addresses:[], companyName:"", wallet:{available:null}}));
  };
  const next = () => render().find(n => n.type === "button" && String(n.props.children).includes("Continue to Airwallex"));
  const enter = (name,value) => {
    const label = render().find(n => n.type === "label" && n.props.children[0] === name);
    assert.ok(label, name);
    walk(label).find(n => n.type === "input").props.onChange({target:{value}});
  };
  render();
  await Promise.resolve();
  assert.ok(render().some(n => n.type === "input" && n.props.checked));
  assert.equal(next().props.disabled, true);
  enter("Recipient name","Test Recipient");
  enter("Street address","Example Street");
  enter("City","  ");
  assert.equal(next().props.disabled, true);
  enter("City","Test City");
  assert.equal(next().props.disabled, false);
  next().props.onClick();
  const card = render().find(n => n.type === "test-card");
  assert.deepEqual(Object.keys(card.props.basket).sort(), ["attempt","country","postcode","qty","quoteId","service","total","variant"]);
  assert.doesNotMatch(JSON.stringify(card.props), /Test Recipient|Example Street|Test City/);
  enter("Street address","Changed Street");
  assert.equal(next().props.disabled, false);
  enter("Postcode","04567-000");
  assert.equal(next().props.disabled, true);
  assert.ok(!render().some(n => n.type === "input" && n.props.checked));
  const field = name => walk(render().find(n => n.type === "label" && n.props.children[0] === name)).find(n => n.type === "input").props;
  render().find(n => n.type === "country-field").props.onChange("AU");
  assert.equal(updated.search, "?qty=2&variant=variant&country=AU");
  assert.equal(field("City").value, "");
  assert.equal(field("Postcode").value, "");
  assert.equal(field("Postcode").required, true);
  assert.equal(field("Recipient name").value, "Test Recipient");
  assert.equal(next().props.disabled, true);
  assert.ok(!render().some(n => n.type === "input" && n.props.checked));
});

test("saved delivery is scoped to the user’s one account and matching destination", async () => {
  const {forCheckout,personalDelivery} = load("lib/personal-delivery.ts");
  const d = {company:"Test Person", phone:"+919999999999", address:"Test Street", city:"Test City", state:"Kerala", country:"IN", postal:"680001"};
  const db = {rpc:async (name,args) => {
    assert.equal(name,"my_personal_delivery");
    assert.deepEqual(args,{p_org:"one"});
    return {data:d,error:null};
  }};
  assert.equal(await personalDelivery(db,["one","two"]),null);
  assert.equal(await personalDelivery(db,["one"]),d);
  assert.equal(forCheckout(d,"AE",""),null);
  assert.equal(forCheckout(d,"IN","680002"),null);
  assert.deepEqual(forCheckout(d,"IN",""),{personal:true,orderNumber:"",name:d.company,phone:d.phone,
    address:{line1:d.address,line2:"",city:d.city,region:d.state,postalCode:d.postal}});
});
