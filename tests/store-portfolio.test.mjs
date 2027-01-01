import test from 'node:test';
import assert from 'node:assert/strict';
import {chosenItems} from '../src/lib/store-conversation.ts';
import {priceProduct,priceForMargin} from '../src/lib/store-builder.ts';
import {blank,copyMarket,shortlist,selection,cents} from '../src/app/dropship/stores/model.ts';
const products=Array.from({length:100},(_,i)=>({id:String(i),title:i===38?'Pet brush':'Generic',category:'Items',minQty:1,image:'sample',days:i+2,cost:i===0?null:400+i}));
test('empty drafts cap at 20 and explicit choices stay exact',()=>{
 for(const n of [1,11,20,21,100])assert.equal(chosenItems({productIds:[]},products.slice(0,n)).length,Math.min(20,n));
 assert.deepEqual(chosenItems({productIds:['56','2']},products),[products[56],products[2]]);
 assert.throws(()=>chosenItems({productIds:products.map(p=>p.id)},products));
});
test('brief relevance, shipping and cost with no missing delivery, duplicate add or overflow',()=>{
 assert.deepEqual(shortlist(products,'Pet accessories',['1'],3),['38','2','3']);
 assert.equal(shortlist(products,'Pet',products.slice(0,19).map(p=>p.id),5).length,1);
});
test('market copies and removals never mutate the original prices',()=>{
 const source={...blank,name:'Home',country:'GB',ids:['a','b'],prices:{a:1799,b:2999}};
 const next=copyMarket(source);assert.equal(next.country,'');assert.deepEqual(next.prices,{});
 assert.deepEqual(selection(source,['b']).prices,{b:2999});assert.equal(source.prices.a,1799);
 assert.equal(cents('12.345'),0);assert.equal(cents('1e5'),0);assert.equal(cents('17.99'),1799);
});
test('suggested prices meet minimum after rounded payment fees',()=>{
 for(const goodsCents of [1,88,1000,10033])for(const goal of [1500,3000,7000]){
 const p={id:'1',goodsCents,handlingCents:25};
 const price=priceForMargin(goodsCents+325,300,goal);
 assert.ok(priceProduct(p,{prices:{1:price},feeBp:300},new Map([['1',{cents:300}]])).marginBp>=goal);
 }
});
