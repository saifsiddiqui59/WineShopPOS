// Online hearing: a drop-in for the browser's SpeechRecognition, for PCs whose
// browser has no Hindi or Marathi on-device speech. Silence never leaves the PC;
// only detected speech is sent, one utterance at a time, and nothing is stored.
export const RATE=16000,FRAME=512;
const START=3,PREROLL=10,HANGOVER=22,MIN_SPEECH=9,MAX_FRAMES=375;
// Loudness gate that follows the shop's background noise (fan, fridge, traffic).
export class SpeechGate{
 constructor(){this.floor=0.004;this.before=[];this.frames=null;this.loud=0;this.quiet=0;this.voiced=0;}
 push(frame){
   let sum=0;for(const x of frame)sum+=x*x;
   const level=Math.sqrt(sum/frame.length),speech=level>Math.max(0.006,this.floor*2.5);
   if(!this.frames){
     // Learn slowly while loud, so a steady new noise stops counting as speech.
     this.floor+=(level-this.floor)*(speech?0.005:level<this.floor?0.2:0.05);
     this.before.push(frame);if(this.before.length>PREROLL)this.before.shift();
     this.loud=speech?this.loud+1:0;
     if(this.loud<START)return null;
     this.frames=this.before;this.before=[];this.quiet=0;this.voiced=START;
     return {type:"start"};
   }
   this.frames.push(frame);
   if(speech){this.voiced++;this.quiet=0;}else this.quiet++;
   const full=this.frames.length>=MAX_FRAMES;
   if(this.quiet<HANGOVER&&!full)return null;
   const frames=this.frames,enough=this.voiced>=MIN_SPEECH;
   if(full)this.floor=Math.max(this.floor,Math.min(level,0.05)*0.5);
   this.frames=null;this.loud=0;
   return {type:"end",frames:enough?frames:null};
 }
}
export function wavBytes(frames){
 const count=frames.reduce((n,f)=>n+f.length,0),bytes=new ArrayBuffer(44+count*2),view=new DataView(bytes);
 const text=(at,s)=>[...s].forEach((c,i)=>view.setUint8(at+i,c.charCodeAt(0)));
 text(0,"RIFF");view.setUint32(4,36+count*2,true);text(8,"WAVEfmt ");view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);
 view.setUint32(24,RATE,true);view.setUint32(28,RATE*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);text(36,"data");view.setUint32(40,count*2,true);
 let at=44;for(const f of frames)for(const x of f){view.setInt16(at,Math.max(-1,Math.min(1,x))*32767,true);at+=2;}
 return bytes;
}
// A stuck or very noisy microphone must not keep sending all day.
export const DAILY_LIMIT=3000;
export function countToday(storage,day){
 try{
   const old=JSON.parse(storage.getItem("luna-online-speech")||"null"),used=(old?.day===day?old.used:0)+1;
   storage.setItem("luna-online-speech",JSON.stringify({day,used}));return used<=DAILY_LIMIT;
 }catch{return true;}
}
const WORKLET=`registerProcessor("luna-frames",class extends AudioWorkletProcessor{constructor(){super();this.f=new Float32Array(${FRAME});this.n=0;}
process(i){const c=i[0][0];if(c)for(const x of c){this.f[this.n++]=x;if(this.n===${FRAME}){this.port.postMessage(this.f);this.f=new Float32Array(${FRAME});this.n=0;}}return true;}});`;
/** hear(frames, language, signal) resolves to what was said, best first: [{transcript, confidence}], or [] for nothing. */
export function onlineRecognition(hear){
 return class OnlineRecognition{
   static async available(){return "available";}
   constructor(){this.processLocally=true;this.results=[];this.queue=Promise.resolve();this.waiting=0;this.failures=0;}
   async start(track){
     this.active=true;this.controller=new AbortController();
     try{
       const context=this.context=new AudioContext({sampleRate:RATE});
       const url=URL.createObjectURL(new Blob([WORKLET],{type:"text/javascript"}));
       try{await context.audioWorklet.addModule(url);}finally{URL.revokeObjectURL(url);}
       if(!this.active){void context.close();return;}
       const rumble=new BiquadFilterNode(context,{type:"highpass",frequency:110}),node=new AudioWorkletNode(context,"luna-frames"),gate=new SpeechGate();
       node.port.onmessage=e=>{
         if(!this.active)return;
         const event=gate.push(e.data);
         if(event?.type==="start")this.onspeechstart?.();
         if(event?.type==="end"){this.onspeechend?.();if(event.frames)this.hear(event.frames);else this.settle();}
       };
       context.createMediaStreamSource(new MediaStream([track])).connect(rumble).connect(node);
       await context.resume();
       if(this.active)this.onstart?.();
     }catch{if(this.active)this.fail("audio-capture");}
   }
   // Nothing usable was said: let the page stop showing "Listening…".
   settle(){this.onresult?.({resultIndex:this.results.length,results:this.results});}
   hear(frames){
     // Falling far behind means the reply would be about an earlier customer.
     if(this.waiting>=4){this.settle();return;}
     this.waiting++;
     this.queue=this.queue.then(async()=>{
       if(!this.active)return;
       try{
         const item=(await hear(frames,this.lang,this.controller.signal)).filter(way=>way.transcript);
         this.failures=0;
         if(!this.active)return;
         if(!item.length){this.settle();return;}
         item.isFinal=true;this.results.push(item);
         this.onresult?.({resultIndex:this.results.length-1,results:this.results});
       }catch(e){
         if(!this.active)return;
         if(e?.fatal||++this.failures>=3)this.fail(e?.message||"network");else this.settle();
       }
     }).finally(()=>{this.waiting--;});
   }
   fail(error){this.onerror?.({error});this.abort();}
   abort(){
     if(!this.active)return;
     this.active=false;this.controller.abort();void this.context?.close().catch(()=>{});this.onend?.();
   }
 };
}
