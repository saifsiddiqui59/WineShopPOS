import test from 'node:test';
import assert from 'node:assert/strict';
import {providerTextDeltas,readLines,splitSpeakable,generalVoicePromptAllowed} from '../supabase/functions/saksh-dev/voiceStream.mjs';

function byteStream(text,chunkSize=7){
  const bytes=new TextEncoder().encode(text);
  return new ReadableStream({start(c){for(let i=0;i<bytes.length;i+=chunkSize)c.enqueue(bytes.slice(i,i+chunkSize));c.close();}});
}
const collect=async generator=>{const result=[];for await(const value of generator)result.push(value);return result;};
const event=choice=>'data: '+JSON.stringify({choices:[choice]})+'\r\n\r\n';
test('provider content is emitted incrementally and UTF-8 and reasoning are handled',async()=>{
  let upstream;
  const body=new ReadableStream({start(c){upstream=c;}});
  const iterator=providerTextDeltas(body);
  upstream.enqueue(new TextEncoder().encode(event({delta:{reasoning:'private',content:'Hello. '}})));
  assert.deepEqual(await iterator.next(),{value:'Hello. ',done:false});
  const bytes=new TextEncoder().encode(event({delta:{content:'नमस्ते'}})+event({delta:{},finish_reason:'stop'})+'data: [DONE]\n\n');
  for(let i=0;i<bytes.length;i+=3)upstream.enqueue(bytes.slice(i,i+3));
  upstream.close();
  assert.deepEqual(await iterator.next(),{value:'नमस्ते',done:false});
  assert.equal((await iterator.next()).done,true);
});
test('incomplete or unexpected tool streams fail closed',async()=>{
  await assert.rejects(()=>collect(providerTextDeltas(byteStream(event({delta:{content:'Partial'}})))),/without completion/);
  await assert.rejects(()=>collect(providerTextDeltas(byteStream(event({delta:{tool_calls:[{}]}})+'data: [DONE]\n'))),/Unexpected tool/);
  await assert.rejects(()=>collect(providerTextDeltas(byteStream(event({delta:{},finish_reason:'length'})))),/Incomplete/);
});
test('NDJSON lines survive split characters and partial frames',async()=>{
  assert.deepEqual(await collect(readLines(byteStream('{"text":"नमस्ते"}\r\n{"type":"done"}\n',2))),['{"text":"नमस्ते"}','{"type":"done"}']);
});
test('speakable phrases are queued before the final response and trailing text flushes',()=>{
  const first=splitSpeakable('Open stock. Then rece');
  assert.deepEqual(first,{phrases:['Open stock.'],rest:'Then rece'});
  assert.deepEqual(splitSpeakable(first.rest+'ive stock।',true),{phrases:['Then receive stock।'],rest:''});
  assert.deepEqual(splitSpeakable('unfinished',true),{phrases:['unfinished'],rest:''});
});

test('oversized complete streaming lines fail closed',async()=>{
 await assert.rejects(()=>collect(readLines(byteStream('x'.repeat(65537)+'\n',70000))),/frame too large/);
});
test('general conversation rejects obvious sensitive and business data queries',()=>{
 assert.equal(generalVoicePromptAllowed('Explain how a barcode works.'),true);
 for(const q of ['my shop revenue','customer email','password 123','hello 9876543210','name@example.com','x'.repeat(501)])assert.equal(generalVoicePromptAllowed(q),false,q);
});
