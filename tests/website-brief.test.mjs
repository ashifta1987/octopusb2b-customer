import assert from 'node:assert/strict';
import test from 'node:test';
import { websiteBrief } from '../src/app/rfq/brief.ts';

test('a website brief carries reviewable fields into the signed-in customer RFQ',()=>{
 assert.deepEqual(websiteBrief({title:'Cup ',qty:'45',targetUsd:'1.50',city:' Dubai ',country:'ae',term:'DDP',notes:'Matte',unknown:'a'}),{title:'Cup',qty:'45',target:'1.50',city:'Dubai',country:'AE',incoterm:'DDP',spec:'Matte'});
 assert.equal(websiteBrief({term:'DAP'}).spec, 'Please quote DAP.');
});
test('invalid fields and unrelated request data do not become draft values',()=>{
 assert.deepEqual(websiteBrief({title:['test'],qty:'-2',country:'ZZZ',term:'ABC',targetUsd:'1000000000000',reference:'ftp://',draft_version:'3'}),{});
 assert.equal(websiteBrief({notes:'a'.repeat(351)}).spec.length,350);
});
