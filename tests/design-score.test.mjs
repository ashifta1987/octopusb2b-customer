import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { reactClient } from "./react-client.mjs";
import * as score from "../src/lib/design-score.ts";
import * as proposal from "../src/lib/design-proposal.ts";
import { defaults, themes, contrast, readDesign } from "../src/lib/store-design.ts";

const items = [
  {category:"Kitchen", description:"One selected item"},
  {category:"Desk", description:"Another selected item"},
];
const look = {headline:"Made for your desk",design:defaults(themes[0])};
const poor = {...look,design:{...look.design, paper:"#ffffff",accent:"#efefef",showCategories:false}};
const report = (base = poor, products = items) => score.designScore(base, products);

test("scoring is deterministic and fixes change only visible controls", () => {
  const copy = structuredClone(poor);
  const {score: initial, improved, checks} = report();
  assert.equal(initial,20);
  assert.equal(checks.reduce((s,c) => s+c.points,0),100);
  assert.deepEqual(proposal.changes(poor,improved),["accent","columns","showDetails","showCategories"]);
  assert.equal(report(improved).score,100);
  assert.deepEqual(report(improved).improved,improved);
  assert.deepEqual(poor,copy);
  assert.equal(report(look,[]),null);
});
test("all themes on light, mid-tone and dark backgrounds produce a valid readable accent", () => {
  for (const theme of themes) for (const paper of ["#ffffff","#757575","#000000"]) {
    const base={...look,design:{...defaults(theme),paper,accent:paper}};
    const {improved}=report(base);
    assert.deepEqual(readDesign(improved.design),improved.design);
    assert.ok(contrast(improved.design.accent,paper)>=4.5);
    assert.equal(improved.design.paper,paper);
    assert.ok(report(improved).score>report(base).score);
  }
});
test("single-item and rail layouts are never penalised for unused grid settings", () => {
  for (const [theme, products] of [[themes[0],[items[0]]],[themes.find(t=>t.layout==="rail"),items]]) {
    const design={...defaults(theme),columns:4,showDetails:true};
    const result=report({...look,design},products);
    assert.equal(result.score,100);
    assert.equal(result.improved.design.columns,4);
  }
});
test("missing copy is flagged without inventing text or turning on empty summaries", () => {
  const draft = {...look,headline:" ",design:{...look.design,showHero:false}};
  const {improved}=report(draft,[{category:"",description:" "}]);
  assert.deepEqual(improved,draft);
  assert.equal(report(draft,[{category:"",description:" "}]).score,65);
  assert.equal(report({...draft,headline:"Our selection"}).improved.design.showHero,true);
  assert.equal(report({...draft,design:{...draft.design,intro:"Our selection"}}).improved.design.showHero,false);
});
test("a GPT accent is checked against the original paper and cannot replace other fields", () => {
  const reply={headline:"Replace me",design:{...defaults(themes[1]),accent:"#003344"}};
  assert.deepEqual(proposal.changes(look,score.checkedAccent(look,reply)),["accent"]);
  assert.equal(score.checkedAccent(look,{...reply,design:{...reply.design,paper:"#000000",accent:"#ffffff"}}),null);
  assert.equal(score.checkedAccent(look,{...reply,design:{...reply.design,paper:"#12566B",accent:"#9DE3F7"}}),null);
  assert.match(score.accentBrief(look.design),/Keep paper exactly #f1f7fa. Replace accent #12566b with a distinct dark/);
  assert.throws(()=>score.checkedAccent(look,{...reply,design:{...reply.design,accent:"blue"}}));
});
const mount=reactClient(process.cwd());
const source=readFileSync("src/components/store-builder/DesignAssistant.tsx","utf8");
function run(check, reply) {
  const previews=[],requests=[],applied=[];
  return mount({
    now:{...poor,name:"Tide Desk"}, items, country:"AE", busy:false,
    lock(){}, preview:(value)=>previews.push(value),apply:value=>applied.push(value),
  }, ui=>check({...ui,previews,requests,applied}),({modules,load})=>{
    Object.assign(modules,{
      "@/lib/design-score":score,
      "@/lib/design-proposal":proposal,
      "@/app/dropship/store-builder/hosted-actions":{
        suggestDesign:async(...args)=>{requests.push(args);return reply;},
      },
    });
    return load("DesignAssistant",source).DesignAssistant;
  });
}
test("before, after, excluded fields and discard keep the preview and score in sync",()=>run(
  async ({click,nodes,button,previews,requests,applied,container})=>{
    await click("Preview fixes · +80 points");
    assert.match(container.textContent,/20 → 100\/100/);
    await click("Before");
    assert.equal(button("Apply selected changes").disabled,true);
    assert.deepEqual(previews.at(-1).design,poor.design);
    await click("After");
    await click(nodes("input").find(n=>n.getAttribute("aria-label")==="Accent"));
    assert.match(container.textContent,/20 → 70\/100/);
    assert.equal(previews.at(-1).design.accent,poor.design.accent);
    await click("Discard proposal");
    assert.equal(previews.at(-1),null);
    assert.deepEqual(applied,[]);
    assert.deepEqual(requests,[]);
  }
));
test("GPT receives just market, name and visual brief and only selected changes reach the editor",()=>run(
  async ({click,input,previews,requests,applied})=>{
    await input("A separate unsent idea");
    await click("Suggest an accent with GPT");
    assert.deepEqual(requests,[["Tide Desk","AE",score.accentBrief(poor.design)]]);
    assert.doesNotMatch(requests[0][2],/Kitchen|selected item|Made for|separate unsent/);
    assert.deepEqual(proposal.changes(poor,previews.at(-1)),["accent"]);
    assert.equal(applied.length,0);
    await click("Apply selected changes");
    assert.deepEqual(applied,[previews.at(-1)]);
  },{ok:true,...look}
));
test("low contrast GPT output cannot create a pending change",()=>run(
  async ({click,button,previews,container})=>{
    await click("Suggest an accent with GPT");
    assert.match(container.textContent,/missed the contrast target/);
    assert.equal(previews.length,0);
    assert.ok(!button("Apply selected changes"));
  },{ok:true,...poor}
));
