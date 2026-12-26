import test from 'node:test';
import assert from 'node:assert/strict';
import {SpeechGate,wavBytes,FRAME,countToday,DAILY_LIMIT} from '../src/lib/lunaOnlineSpeech.mjs';
import {allowSpeech,readTranscript,speechLanguage,transcribe,validWav} from '../supabase/functions/saksh-dev/transcribe.mjs';
const noise=level=>Float32Array.from({length:FRAME},(_,i)=>level*Math.SQRT2*Math.sin(i*1.7));
const run=(gate,level,frames)=>{const out=[];for(let i=0;i<frames;i++){const e=gate.push(noise(level));if(e)out.push(e);}return out;};
test('gate sends speech with its first syllable and ignores silence, clicks and steady noise',()=>{
 const gate=new SpeechGate();
 assert.deepEqual(run(gate,0.002,60),[]);
 assert.equal(run(gate,0.1,30)[0].type,'start');
 const [end]=run(gate,0.002,30);assert.equal(end.type,'end');assert.ok(end.frames.length>=30+22);
 run(gate,0.1,4);assert.equal(run(gate,0.002,30)[0].frames,null);
 // A fan switched on: at most a few false starts, then learned as background.
 const events=run(gate,0.03,3000).filter(e=>e.type==='start').length;assert.ok(events<=4,String(events));
 assert.deepEqual(run(gate,0.03,300),[]);
 assert.equal(run(gate,0.2,30)[0].type,'start');
});
test('long speech is cut below the server size limit and encoded as WAV',()=>{
 const gate=new SpeechGate(),ends=run(gate,0.1,400).filter(e=>e.type==='end');
 const bytes=new Uint8Array(wavBytes(ends[0].frames));assert.equal(validWav(bytes),true);assert.equal(validWav(bytes.slice(4)),false);
});
test('daily and per-minute limits stop a stuck microphone',()=>{
 const m=new Map(),store={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)};
 for(let i=0;i<DAILY_LIMIT;i++)assert.equal(countToday(store,'d1'),true);
 assert.equal(countToday(store,'d1'),false);assert.equal(countToday(store,'d2'),true);
 for(let i=0;i<30;i++)assert.equal(allowSpeech('u',1000),true);
 assert.equal(allowSpeech('u',1000),false);assert.equal(allowSpeech('v',1000),true);assert.equal(allowSpeech('u',62000),true);
});
test('doubtful transcripts are dropped and the provider gets no shop data',async()=>{
 assert.deepEqual(readTranscript({segments:[{text:' दो कोरोना ',avg_logprob:-0.1,no_speech_prob:0},{text:'Budweiser',avg_logprob:-1.2,no_speech_prob:0}]}),{text:'दो कोरोना',confidence:0.9});
 assert.deepEqual(readTranscript({segments:[{text:'thank you',avg_logprob:-0.2,no_speech_prob:0.9}]}),{text:'',confidence:null});
 assert.equal(speechLanguage('en-IN'),'hi');
 let sent;await transcribe(new Uint8Array(50),'mr-IN','k',async(url,o)=>{sent=o.body;return {ok:true,json:async()=>({segments:[]})};});
 assert.deepEqual([...sent.keys()].sort(),['file','language','model','response_format','temperature']);assert.equal(sent.get('language'),'mr');
 await assert.rejects(transcribe(new Uint8Array(50),'hi-IN','k',async()=>({ok:false,status:429})),{status:429});
});
