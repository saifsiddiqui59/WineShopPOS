import test from 'node:test';import assert from 'node:assert/strict';
import {nextVisionSuggestion,validVisionSamples,canContinueVoice} from '../src/lib/sakshCounterVision.mjs';
test('requires two distinct frames with conservative margin and at least two samples',()=>{
 const a=[{productId:'a',score:.88,photos:3},{productId:'b',score:.65,photos:2}];
 const first=nextVisionSuggestion(null,a);assert.equal(first.ready,false);assert.equal(nextVisionSuggestion(first,a).ready,true);
 assert.equal(nextVisionSuggestion(first,[{productId:'b',score:.9,photos:2},{productId:'a',score:.7,photos:2}]).ready,false);
 assert.equal(nextVisionSuggestion(first,[{...a[0],score:.66},a[1]]).productId,null);
 assert.equal(nextVisionSuggestion(first,[{...a[0],photos:1},a[1]]).ready,false);
 assert.equal(nextVisionSuggestion(first,[a[0]]).ready,false);
});
test('exclude shared, inactive, malformed or incompatible vectors',()=>{const samples=[{productId:'a',vector:[1,0]},{productId:'a',shared:true,vector:[1,0]},{productId:'b',vector:[1,0]},{productId:'a',vector:[NaN,0]},{productId:'a',vector:[1]}];assert.equal(validVisionSamples(samples,[{id:'a',active:true},{id:'b',active:false}],2).length,1)});
test('voice rearm only when visible, reviewed and silent',()=>{const s={visible:true,expired:false,pending:false,reviewing:false,speaking:false,counterBusy:false};assert.equal(canContinueVoice(s),true);for(const k of ['expired','pending','reviewing','speaking','counterBusy'])assert.equal(canContinueVoice({...s,[k]:true}),false);assert.equal(canContinueVoice({...s,visible:false}),false)});
