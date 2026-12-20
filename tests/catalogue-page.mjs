import test from "node:test";
import assert from "node:assert/strict";
import {productPage, PRODUCT_PAGE, PROJECT_PAGE, HQ_BATCH} from "../src/lib/catalogue-page.ts";

test("successive 60-product pages preserve HQ order and IDs across 24-row batches", async()=>{
  assert.equal(PRODUCT_PAGE,60);
  assert.equal(PROJECT_PAGE,30);
  for(const size of [0,2,24,59,60,61,120,121,271]){
    const all=Array.from({length:size},(_,i)=>({id:String(i)}));
    const read=async n=>({data:{total:size,rows:all.slice((n-1)*HQ_BATCH,n*HQ_BATCH),categories:["A"]},error:null});
    const found=[];
    for(let page=1;page<=Math.ceil(size/60)+1;page++){
      const {data}=await productPage(page,read,x=>x.id);
      assert.equal(data.page,page);
      assert.deepEqual(data.categories,["A"]);
      assert.deepEqual(data.rows,all.slice((page-1)*60,page*60));
      found.push(...data.rows);
    }
    assert.deepEqual(found,all);
  }
});
test("a failed batch cannot silently shorten the catalogue",async()=>{
  const result=await productPage(1,async n=>n===2?{error:{message:"Offline"},data:null}:{data:{rows:[],total:90},error:null},r=>r.id);
  assert.equal(result.data,null);
  assert.equal(result.error.message,"Offline");
});
