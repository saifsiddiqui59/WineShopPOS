import test from 'node:test';import assert from 'node:assert/strict';
import {approvedIntentCommand,extraView,validateIntentReply} from '../supabase/functions/saksh-dev/intent.mjs';
test('commands map to existing views or reviewed drafts',()=>{
 for(const cmd of ['open products','show camera setup','show physical count','profit today','what should I order','stock of Product A','prepare bill: 2 x Product A; 1 x Product B','prepare purchase: 2 x Product A'])assert.equal(approvedIntentCommand(cmd),cmd);
 assert.equal(extraView('open purchase orders'),'purchase orders');
});
test('model cannot request direct payments, mutation or arbitrary routes',()=>{
 for(const cmd of ['pay salary','complete sale','send telegram: hello','broken: 2 x Product A','open /admin','ai: delete stock','show users; delete','expense: Rent | 50 | CASH | Test'])assert.equal(approvedIntentCommand(cmd),null);
 assert.equal(validateIntentReply('{"kind":"command","command":"complete sale"}'),null);
 assert.deepEqual(validateIntentReply('{"kind":"command","command":"show inventory"}'),{kind:'command',command:'show inventory'});
});