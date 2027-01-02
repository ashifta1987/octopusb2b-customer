const {JSDOM,VirtualConsole}=require("jsdom");
const assert=require("node:assert/strict");
const html=require("node:fs").readFileSync(process.argv[2]||"MCP-Store-Builder.html","utf8");
const errors=[];
const vc=new VirtualConsole();
vc.on("jsdomError",err=>errors.push(err.message));
const sleep=()=>new Promise(r=>setTimeout(r,40));
async function run(){
  const {window:w}=new JSDOM(html,{runScripts:"dangerously",pretendToBeVisual:true,virtualConsole:vc,
    beforeParse(win){win.HTMLElement.prototype.scrollIntoView=()=>{};}});
  const all=sel=>Array.from(w.document.querySelectorAll(sel));
  const one=sel=>w.document.querySelector(sel);
  const button=text=>all("button").find(x=>x.textContent.includes(text));
  async function change(el,value){
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),"value").set.call(el,value);
    el.dispatchEvent(new w.Event(el.tagName==="SELECT"?"change":"input",{bubbles:true}));
    await sleep();
  }
  async function click(el){assert(el);assert(!el.disabled);el.click();await sleep()}
  await sleep();
  assert.deepEqual(errors,[]);
  assert(button("Choose products").disabled);
  async function chooseCountry(code){
    await click(one(".ob-country-trigger"));
    await click(all(".ob-country-code").find(el=>el.textContent===code).closest('[role="option"]'));
  }
  await chooseCountry("AU");
  await change(one("[placeholder^='e.g.']"),"Tide Home");
  assert(button("Choose products").disabled);
  await chooseCountry("GB");

  await click(button("Choose products"));
  assert.equal(all("article").length,5);
  const boxes=all("article input[type=checkbox]");
  assert(boxes[4].disabled);
  await click(button("Select available results"));
  assert.equal(all("article input:checked").length,4);
  await click(button("Deselect results"));
  assert.equal(all("article input:checked").length,0);
  await click(boxes[0]); await click(boxes[1]);
  await change(one("aside input[type=number]"),"42");
  await click(button("Apply to selected"));
  assert.equal(one("article input[type=number]").value,"42");
  await change(one("article input[type=number]"),"14");
  assert(one("[role=alert]"));
  assert(button("Select theme").disabled);
  await change(one("article input[type=number]"),"50");
  assert.equal(all("article input[type=number]")[1].value,"42");
  await change(one("input[type=search]"),"soap");
  assert.equal(all("article").length,1);
  assert.equal(one('article input[inputmode="decimal"]').value,"23.42");
  await click(button("Select theme"));
  await click(button("Paid themes"));
  await click(button("Compare two"));
  assert(w.document.body.textContent.includes("price difference"));
  await click(button("Free themes"));
  await click(one('button[aria-label="Preview Linen"]'));
  await click(button("Use this theme"));
  assert(button("Preview link").disabled);
  await click(one("input[type=checkbox]"));
  await click(button("Preview link"));
  assert.deepEqual(errors,[]);
  const [link,prompt]=["MCP link","complete prompt"].map(x=>one('textarea[aria-label="'+x+'"]').value);
  assert(link.startsWith("https://example.invalid/"));
  assert(prompt.includes("Add to Cart")&&prompt.includes("Buy Now")&&prompt.includes("Guest checkout"));
  assert(prompt.includes("Payment gateway")&&prompt.includes("live payments and order submission off"));
  assert(prompt.includes(link)&&prompt.includes("Tide Home")&&prompt.includes("Theme Bank · Linen"));
  assert(!prompt.includes("23.42"));
  assert(one("section").textContent.includes("2 selected"));
  await click(button("Copy MCP link"));
  assert(one("section").textContent.includes("Selected."));
  let copied;
  w.navigator.clipboard={writeText:async value=>{copied=value}};
  await click(button("Copy complete prompt"));
  assert.equal(copied,prompt);
  await click(button("Back to products"));
  assert(!button("Preview link"));
  await click(button("Refresh prices"));
  assert.equal(one("article input[type=number]").value,"50");
  assert.deepEqual(errors,[]);
  w.close();
  console.log("UI checks passed for market, postcode, selection, search, delivery, margins, permission, handoff, copy and refresh.");
}
run().catch(err=>{console.error(err,errors);process.exitCode=1});
