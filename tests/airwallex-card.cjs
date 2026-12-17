const {test}=require("node:test");
const assert=require("node:assert/strict");
const ts=require("typescript");
const fs=require("node:fs");
const code=ts.transpileModule(fs.readFileSync("src/components/catalogue/SampleDemoCard.tsx","utf8"),{
  fileName:"SampleDemoCard.tsx",compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}
}).outputText;
const turn=()=>new Promise(resolve=>setImmediate(resolve));
function render({restore=false}={}){
  let index=0,timer,launches=0,destroyed=0,mounted=false;
  const state=[],handlers={},requests=[],mod={};
  function slot(initial){const i=index++;if(i>=state.length)state.push(initial);return i;}
  const imports={
    react:{
      useState(initial){const i=slot(initial);return [state[i],v=>state[i]=typeof v==="function"?v(state[i]):v]},
      useRef(initial){return state[slot({current:initial})]},
      useEffect(effect){if(index===state.length){slot(null);effect()}else index++},
    },
    "react/jsx-runtime":require("react/jsx-runtime"),
    "@airwallex/components-sdk":{
      init:async()=>({}),
      createElement:async()=>({
        on:(name,fn)=>{if(mounted)handlers[name]=fn},
        mount(){mounted=true},destroy(){destroyed++},confirm:async()=>{launches++},
      }),
    },
  };
  const fetch=async url=>{
    requests.push(url.split("/").pop());
    return Response.json({amount:553,ref:"fixture",found:true,retry:true,
      confirmed:restore||url.endsWith("verify"),proof:"fixture"});
  };
  new Function("exports","require","sessionStorage","window","fetch",code)(mod,key=>imports[key],
    {getItem:()=>restore?"attempt":null,setItem(){}},{setTimeout:fn=>{timer=fn},clearTimeout:()=>{timer=null}},fetch);
  const walk=x=>Array.isArray(x)?x.flatMap(walk):x?.props?[x,...walk(x.props.children)]:[];
  function button(){
    index=0;
    const tree=mod.SampleDemoCard({basket:{attempt:"attempt",total:553},storageKey:"fixture",onBusy(){}});
    return walk(tree).find(x=>x.type==="button")?.props;
  }
  return {button,handlers,requests,timeout:()=>timer?.(),launches:()=>launches,destroyed:()=>destroyed};
}
test("no submit until SDK ready and complete, two rapid clicks confirm only once",async()=>{
  const f=render();
  assert.ok(f.button().disabled);
  await turn();
  f.handlers.ready();
  assert.ok(f.button().disabled);
  f.handlers.change({detail:{completed:true,error:null}});
  const pay=f.button();
  assert.equal(pay.disabled,false);
  pay.onClick();pay.onClick();await turn();
  assert.equal(f.launches(),1);
  assert.deepEqual(f.requests,["start","verify"]);
  assert.equal(f.button(),undefined);
});
test("a verified receipt returns without mounting a new card",async()=>{
  const f=render({restore:true});f.button();await turn();
  assert.equal(f.button(),undefined);
  assert.deepEqual(f.requests,["resume"]);
  assert.equal(f.handlers.ready,undefined);
});
test("an unresponsive card element can be reloaded without an intent",async()=>{
  const f=render();f.button();await turn();f.timeout();
  assert.equal(f.destroyed(),1);
  assert.equal(f.button().children,"Reload card fields");
  assert.equal(f.requests.length,0);
});
