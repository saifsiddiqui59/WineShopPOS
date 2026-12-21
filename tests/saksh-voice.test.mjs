import test from 'node:test';
import assert from 'node:assert/strict';
import {extractWakePhrase,voiceFinal} from '../src/lib/sakshVoice.mjs';
test('wake detection recognizes bounded English and Devanagari phrases',()=>{
  assert.deepEqual(extractWakePhrase('Hey Saksh, show dashboard'),{detected:true,command:'show dashboard'});
  assert.deepEqual(extractWakePhrase('हे साक्ष डॅशबोर्ड दाखवा'),{detected:true,command:'डॅशबोर्ड दाखवा'});
  assert.equal(extractWakePhrase('they saksh').detected,false);
  assert.equal(extractWakePhrase('hey saksham').detected,false);
});
test('standby ignores unrelated conversation, wake opens command review',()=>{
  assert.deepEqual(voiceFinal('standby','cash'),{state:'standby',command:''});
  assert.deepEqual(voiceFinal('standby','Hey Saksh'),{state:'awake',command:''});
  assert.deepEqual(voiceFinal('awake','cash'),{state:'review',command:'cash'});
  assert.deepEqual(voiceFinal('review','add another'),{state:'review',command:''});
});
test('combined wake and command and push-to-talk require review',()=>{
  assert.deepEqual(voiceFinal('standby','Hey Saksh start billing'),{state:'review',command:'start billing'});
  assert.deepEqual(voiceFinal('push','confirm payment'),{state:'review',command:'confirm payment'});
});
