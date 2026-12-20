import test from 'node:test';
import assert from 'node:assert/strict';
import {makeThread,patchThread,appendTurn,addCorrection,MAX_TURNS} from '../src/lib/sakshThreads.mjs';
test('async completion lands in originating conversation',()=>{
  let threads=[makeThread('billing'),makeThread('reports')];
  threads=patchThread(threads,'billing',{pending:true,draft:'draft bill'});
  threads=patchThread(threads,'reports',{pending:true,draft:'draft report'});
  threads=appendTurn(threads,'reports',{id:'r1',role:'Saksh',message:'report ready'});
  threads=patchThread(threads,'reports',{pending:false});
  threads=appendTurn(threads,'billing',{id:'b1',role:'Saksh',message:'bill ready'});
  assert.equal(threads[0].turns[0].id,'b1');
  assert.equal(threads[1].turns[0].id,'r1');
  assert.equal(threads[0].pending,true);
  assert.equal(threads[1].draft,'draft report');
});
test('correction becomes user turn without overwriting AI reply or touching another thread',()=>{
  let threads=[makeThread('a'),makeThread('b')];
  threads=appendTurn(threads,'a',{id:'original',role:'Saksh',message:'Product A x 3'});
  threads=patchThread(threads,'a',{edit:{id:'original',text:'Product B x 2'}});
  const result=addCorrection(threads,'a','original','Product B x 2','correction');
  assert.equal(result[0].turns[0].message,'Product A x 3');
  assert.deepEqual(result[0].turns[1],{id:'correction',role:'You',message:'Product B x 2',kind:'correction',replyTo:'original'});
  assert.equal(result[0].edit,null);
  assert.equal(result[1],threads[1]);
  assert.equal(addCorrection(threads,'b','original','x','bad'),threads);
  assert.equal(addCorrection(threads,'a','original','Product A x 3','bad'),threads);
});
test('conversation history bounded and first user turn names conversation',()=>{
  let threads=[makeThread('a')];
  threads=appendTurn(threads,'a',{id:'first',role:'You',message:'Today sales'});
  for(let i=0;i<MAX_TURNS+3;i++)threads=appendTurn(threads,'a',{id:String(i),role:'Saksh',message:'x'});
  assert.equal(threads[0].title,'Today sales');
  assert.equal(threads[0].turns.length,MAX_TURNS);
});
