import test from 'node:test';
import assert from 'node:assert/strict';
import {extractWakePhrase,voiceFinal,canAutoSubmitVoice,joinVoiceSegments,isVoiceInterrupt,voiceHelpQuery,canMonitorInterruption,detectVoiceLanguage,isBareVoiceStop,prepareRecognitionAudio,releaseAudioStream} from '../src/lib/sakshVoice.mjs';
test('wake detection recognizes bounded English and Devanagari phrases',()=>{
  assert.deepEqual(extractWakePhrase('Hey Luna, show dashboard'),{detected:true,command:'show dashboard'});
  assert.deepEqual(extractWakePhrase('हे लूना बिलिंग'),{detected:true,command:'बिलिंग'});
  assert.equal(extractWakePhrase('hey lunar').detected,false);
  assert.equal(isVoiceInterrupt('Hey Luna, stop'),true);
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

test('hands-free allowlist never submits mutations, AI or compound commands',()=>{
  for(const value of ['show dashboard','show inventory','open profit','show low stock','डॅशबोर्ड दाखवा'])assert.equal(canAutoSubmitVoice(value),true,value);
  for(const value of ['show inventory and add a bottle','cash','add bottle','confirm payment','AI: show inventory','broken: 2 x Product','send telegram','prepare bill: 2 x Product','show billing','open receive stock'])assert.equal(canAutoSubmitVoice(value),false,value);
});
test('final and interim voice segments are joined and bounded',()=>{
  assert.equal(joinVoiceSegments([' show','inventory ',' today']),'show inventory today');
  assert.equal(joinVoiceSegments(['x'.repeat(600)]).length,500);
});

test('spoken interruption requires an explicit wake phrase and never matches transaction instructions',()=>{
  for(const value of ['Hey Saksh, stop','Hey Saksh stop speaking','हे साक्ष थांबा','हे साक्ष रुको'])assert.equal(isVoiceInterrupt(value),true,value);
  for(const value of ['stop','stop billing','hey saksh stop payment','hey saksh add a bottle','hey saksh stop and send message','stop speaking hey saksh'])assert.equal(isVoiceInterrupt(value),false,value);
});
test('spoken help routing is explicit, bounded and not a transaction command',()=>{
  for(const value of ['how do I receive stock','how to print a receipt','AI help: inventory','help me with billing'])assert.ok(voiceHelpQuery(value),value);
  for(const value of ['add two bottles','confirm payment','send telegram','show inventory','how to '+'x'.repeat(501)])assert.equal(voiceHelpQuery(value),null,value);
});
test('interruption monitor requires local opt-in and exclusive microphone ownership',()=>{
  const ready={enabled:true,visible:true,expired:false,speaking:true,recognizing:false,checking:false,localAvailable:true,blocked:false};
  assert.equal(canMonitorInterruption(ready),true);
  for(const key of ['enabled','visible','speaking','localAvailable'])assert.equal(canMonitorInterruption({...ready,[key]:false}),false,key);
  for(const key of ['expired','recognizing','checking','blocked'])assert.equal(canMonitorInterruption({...ready,[key]:true}),false,key);
});

test('reply language hints distinguish explicit Hindi Marathi and English markers',()=>{
 assert.equal(detectVoiceLanguage('मला स्टॉक दाखवा','hi-IN'),'mr-IN');
 assert.equal(detectVoiceLanguage('मुझे बताओ','mr-IN'),'hi-IN');
 assert.equal(detectVoiceLanguage('Hello there','mr-IN'),'en-IN');
 assert.equal(detectVoiceLanguage('नमस्ते','mr-IN'),'mr-IN');
});
test('bare stop never matches transaction commands',()=>{
 assert.equal(isBareVoiceStop('stop speaking'),true);
 assert.equal(isBareVoiceStop('stop payment'),false);
 assert.equal(isBareVoiceStop('थांबा'),true);
 assert.equal(isBareVoiceStop('stop and send telegram'),false);
});
test('enhanced local capture stops stale microphone tracks and requests audio constraints',async()=>{
 let stopped=0;const track={readyState:'live',stop:()=>stopped++};
 const stream={getTracks:()=>[track],getAudioTracks:()=>[track]};
 const devices={getUserMedia:async constraints=>{assert.equal(constraints.audio.echoCancellation,true);assert.equal(constraints.audio.noiseSuppression,true);assert.equal(constraints.video,false);return stream;}};
 assert.equal(await prepareRecognitionAudio(devices,()=>false),null);
 assert.equal(stopped,1);
 const ready=await prepareRecognitionAudio(devices,()=>true);
 assert.equal(ready.track,track);releaseAudioStream(ready.stream);assert.equal(stopped,2);
});

import {isBillingWakeCommand} from '../src/lib/sakshVoice.mjs';
test('billing wake navigation is exact and does not imply execution',()=>{
 for(const text of ['Hey SAKSH, billing','start billing','bill','बिलिंग शुरू करो','बिल करा'])assert.equal(isBillingWakeCommand(text),true);
 for(const text of ['Hey SAKSH','bill for 2 bottles','pay bill','complete billing','show bill 123'])assert.equal(isBillingWakeCommand(text),false);
});

import {localRecognitionRestart} from '../src/lib/sakshVoice.mjs';
test('local recognition restarts promptly after normal speech and bounds rapid restart loops',()=>{
 assert.deepEqual(localRecognitionRestart({elapsedMs:250,hadFinal:true,rapidEnds:4}),{rapidEnds:0,delayMs:100,stop:false});
 assert.deepEqual(localRecognitionRestart({elapsedMs:2100,rapidEnds:4}),{rapidEnds:0,delayMs:100,stop:false});
 let rapidEnds=0;const delays=[];
 for(let i=0;i<5;i++){const result=localRecognitionRestart({elapsedMs:20,rapidEnds});rapidEnds=result.rapidEnds;delays.push(result.delayMs);assert.equal(result.stop,i===4);}
 assert.deepEqual(delays,[200,400,800,1600,1600]);
});

import {riskCountRequest} from '../src/lib/sakshVoice.mjs';
test('risk count navigation is bounded, local and never executes counts',()=>{
 for(const cmd of ['Which products should I count today?','Show high-risk products','Start counting the top 10 risky products','open risk-based stock count','Hey Saksh, show high-risk products','जोखिम वाले प्रोडक्ट दिखाओ','जोखमीचे प्रोडक्ट दाखवा']){assert.deepEqual(riskCountRequest(cmd),{limit:10},cmd);assert.equal(canAutoSubmitVoice(cmd),true,cmd);}
 assert.deepEqual(riskCountRequest('start counting the top five risky products'),{limit:5});assert.deepEqual(riskCountRequest('show top 50 high risk products'),{limit:50});
 for(const cmd of ['count 0 x Product A','start counting top 51 risky products','show high-risk products and approve count','approve stock count','mark unseen zero','start stock count','show high-risk products and delete stock']){assert.equal(riskCountRequest(cmd),null,cmd);assert.equal(canAutoSubmitVoice(cmd),false,cmd);}
});

test('localized risk navigation honors explicit limits without interpreting stock mutations',()=>{
 for(const [command,limit] of [['टॉप ५ जोखिम वाले प्रोडक्ट दिखाओ',5],['दहा जोखमीचे प्रोडक्ट दाखवा',10],['२० जोखमीचे प्रोडक्ट मोजण्यासाठी दाखवा',20],['top 5 risky products dikhao',5],['pach risky products dakhva',5],['aaj konte product mojayche',10],['५० जोखिम वाले प्रोडक्ट दिखाओ',50]]){
  assert.deepEqual(riskCountRequest(command),{limit},command);assert.equal(canAutoSubmitVoice(command),true,command);
 }
 for(const command of ['५१ जोखिम वाले प्रोडक्ट दिखाओ','० जोखमीचे प्रोडक्ट दाखवा','top 51 risky products dikhao','५ जोखिम वाले प्रोडक्ट दिखाओ और स्टॉक घटाओ','top 5 risky products dikhao and approve','५ जोखमीचे प्रोडक्ट मोजा आणि मंजूर करा']){
  assert.equal(riskCountRequest(command),null,command);assert.equal(canAutoSubmitVoice(command),false,command);
 }
});

test('Luna and legacy wake prefixes preserve bounded local risk navigation',()=>{
 for(const [command,limit] of [['Hey Luna, show top 20 risky products',20],['Hey Loona, show risk count',10],['हे लूना टॉप ५ जोखिम वाले प्रोडक्ट दिखाओ',5],['हे लुना पाच जोखमीचे प्रोडक्ट दाखवा',5],['Hey Saksh, show risk count',10]]){
  assert.deepEqual(riskCountRequest(command),{limit},command);assert.equal(canAutoSubmitVoice(command),true,command);
 }
 for(const command of ['Hey Lunatic, show risk count','Hey Luna, show top 51 risky products','Hey Luna, show risk count and approve','हे लूना पाच जोखमीचे प्रोडक्ट दाखवा आणि मंजूर करा']){
  assert.equal(riskCountRequest(command),null,command);assert.equal(canAutoSubmitVoice(command),false,command);
 }
});

import {catalogueSpeechHints,configureSpeechHints,reusableMicrophone,microphoneHealth,observeMicrophone,microphoneLevel,hasCounterWake,incompleteBillingFinal,joinBillingFinal,BILLING_FRAGMENT_MS} from '../src/lib/sakshVoice.mjs';
test('catalogue contextual hints are local, active-only and bounded',()=>{
 const products=[{id:'a',active:true,name:'Tuborg Classic CAN',brand:'Tuborg',barcode:'111',price:200},{id:'b',active:false,name:'Old product'}];
 const hints=catalogueSpeechHints(products,[{name:'टुबॉर्ग',productId:'a'},{name:'old',productId:'b'}]);
 assert.deepEqual(hints.map(h=>h.phrase),['टुबॉर्ग','Tuborg','Tuborg Classic CAN']);
 assert.equal(catalogueSpeechHints(products,[],1).length,1);
 class Phrase{constructor(phrase,boost){this.phrase=phrase;this.boost=boost;}}
 const recognition={processLocally:true,phrases:[]};
 assert.deepEqual(configureSpeechHints(recognition,Phrase,hints),{status:'ready',count:3});
 assert.equal(recognition.phrases[0].phrase,'टुबॉर्ग');
 assert.equal(configureSpeechHints({processLocally:false,phrases:[]},Phrase,hints).status,'unsupported');
 assert.equal(configureSpeechHints({processLocally:true},Phrase,hints).status,'unsupported');
 assert.equal(configureSpeechHints({processLocally:true,phrases:[]},class{constructor(){throw Error('unsupported')}},hints).status,'unavailable');
});
test('device-specific microphone capture and lifecycle report real capabilities',async()=>{
 let stopped=0;const listeners=new Map();
 const track={readyState:'live',label:'USB fixture',muted:false,enabled:true,stop:()=>stopped++,getSettings:()=>({noiseSuppression:true,autoGainControl:false}),addEventListener:(e,f)=>listeners.set(e,f),removeEventListener:e=>listeners.delete(e)};
 const stream={getTracks:()=>[track],getAudioTracks:()=>[track]};
 const capture=await prepareRecognitionAudio({getUserMedia:async c=>{assert.deepEqual(c.audio.deviceId,{exact:'usb'});return stream;}},()=>true,'usb');
 assert.equal(reusableMicrophone({...capture,deviceId:'usb'},'usb'),true);
 assert.equal(reusableMicrophone({...capture,deviceId:'usb'},'other'),false);
 assert.deepEqual(microphoneHealth(track),{state:'connected',label:'USB fixture',noise:true,gain:false,echo:null});
 const states=[];const cleanup=observeMicrophone(track,h=>states.push(h.state));
 track.muted=true;listeners.get('mute')();assert.equal(reusableMicrophone({...capture,deviceId:'usb'},'usb'),false);
 track.readyState='ended';listeners.get('ended')();assert.deepEqual(states,['muted','disconnected']);
 cleanup();assert.equal(listeners.size,0);releaseAudioStream(stream);assert.equal(stopped,1);
 assert.equal(microphoneLevel(new Float32Array([0,0])),0);
 assert.equal(microphoneLevel(new Float32Array([.5,-.5])),100);
});
test('only bounded unfinished billing finals join and noisy counter wake is anchored',()=>{
 for(const cmd of ['bill for two','Hey Luna bill for 2','बिल बनाओ दोन'])assert.equal(incompleteBillingFinal(cmd),true,cmd);
 assert.equal(incompleteBillingFinal('two',true),true);
 for(const cmd of ['no three','add two','bill for two Tuborg','show dashboard','two'])assert.equal(incompleteBillingFinal(cmd),false,cmd);
 assert.equal(hasCounterWake('Hey Luna, bill for two'),true);
 assert.equal(hasCounterWake('customer says Hey Luna bill for two'),false);
 assert.equal(hasCounterWake('Hey Lunatic bill for two'),false);
 assert.equal(hasCounterWake('hey stranger hey Luna bill for two'),false);
 const fragment={text:'bill for two',until:1000+BILLING_FRAGMENT_MS,alternatives:[{transcript:'bill for two',confidence:.8},{transcript:'bill for three',confidence:.75}]};
 const final={text:'Fixture Alpha',alternatives:[{transcript:'Fixture Alpha',confidence:.9}]};
 assert.equal(joinBillingFinal(fragment,final,1200).text,'bill for two Fixture Alpha');
 assert.deepEqual(joinBillingFinal(fragment,final,1200).alternatives.map(x=>x.confidence),[.8,.75]);
 assert.equal(joinBillingFinal(fragment,final,3000),null);
 assert.equal(joinBillingFinal(fragment,{text:'Hey Luna bill for four'},1200),null);
 assert.equal(joinBillingFinal(fragment,{text:'no three'},1200),null);
});

import {localMicStartWatchdog,LOCAL_MIC_START_TIMEOUT_MS} from '../src/lib/sakshVoice.mjs';
test('local microphone start watchdog fires only for the current uncancelled attempt',()=>{
 let callback,cleared=0,fired=0,valid=true;
 const timers={schedule:(fn,delay)=>{assert.equal(delay,LOCAL_MIC_START_TIMEOUT_MS);callback=fn;return 1;},cancel:id=>{assert.equal(id,1);cleared++;}};
 const stop=localMicStartWatchdog(()=>valid,()=>fired++,timers);
 stop();stop();callback();assert.equal(fired,0);assert.equal(cleared,1);
 localMicStartWatchdog(()=>valid,()=>fired++,timers);valid=false;callback();assert.equal(fired,0);
 valid=true;const done=localMicStartWatchdog(()=>valid,()=>fired++,timers);callback();callback();done();assert.equal(fired,1);assert.equal(cleared,1);
});
