import test from 'node:test';import assert from 'node:assert/strict';
import {parseFinanceDraft,formatFinanceDraft,findUniqueActive,reportIntent} from '../src/lib/sakshFinance.mjs';
const today='2026-12-21';
test('expense and payroll drafts are explicit, editable and bounded',()=>{
 for(const s of ['expense: Rent | 1200.50 | UPI | December rent','absent: Employee A | 2026-12-20','advance: Employee A | 500 | CASH','salary: Employee A | 2026-11 | BANK_TRANSFER']){
  const d=parseFinanceDraft(s,today);assert.ok(d,s);assert.deepEqual(parseFinanceDraft(formatFinanceDraft(d),today),d);
 }
 for(const s of ['expense: Rent | -1 | CASH | test','expense: Rent | 2.555 | CASH | test','advance: A | 0 | CASH','absent: A | 2026-02-30','absent: A | 2026-12-22','salary: A | 2027-01 | UPI'])assert.equal(parseFinanceDraft(s,today),null,s);
});
test('only one active employee/category may be selected',()=>{assert.equal(findUniqueActive([{name:'Rent',id:'a'}],'rent').id,'a');assert.equal(findUniqueActive([{name:'Rent'},{name:'rent'}],'rent'),null);assert.equal(findUniqueActive([{name:'Rent',active:false}],'rent'),null);});
test('read-only report intent is explicit',()=>{assert.deepEqual(reportIntent("today's sales"),{metric:'sales',period:'TODAY'});assert.deepEqual(reportIntent("profit this month"),{metric:'profit',period:'MTD'});assert.equal(reportIntent('pay salaries'),null);assert.equal(reportIntent('expenses'),null);});
