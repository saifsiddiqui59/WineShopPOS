// Wake phrase recognition is separate from command execution. Never execute interim speech.
const WAKE = /(?:^|[\s,।.!?])(?:hey|हे|हेय)\s+(?:saksh|saaksh|साक्ष|सक्ष|साक्श)(?=$|[\s,।.!?])/iu;
export function extractWakePhrase(value){
  const text=String(value||"").trim();
  const match=WAKE.exec(text);
  return match?{detected:true,command:text.slice(match.index+match[0].length).replace(/^[\s,।.!?]+/u,"").trim()}:{detected:false,command:""};
}
export function voiceFinal(state,value){
  const text=String(value||"").trim().slice(0,500);
  if(!text)return {state,command:""};
  if(state==="standby"){
    const wake=extractWakePhrase(text);
    return wake.detected?{state:wake.command?"review":"awake",command:wake.command}:{state:"standby",command:""};
  }
  if(state==="awake"||state==="push")return {state:"review",command:text};
  return {state,command:""};
}

 // Only exact, local read-only commands may bypass transcript review in an opted-in voice session.
 // Never auto-submit AI requests, cart edits, payment, stock mutations or messages.
export function canAutoSubmitVoice(value){
  const text=String(value||"").trim().replace(/[।.!?]+$/u,"").trim();
  return /^(?:(?:show|open) (?:dashboard|inventory|low stock|profit|reports|stock health)|dashboard|डैशबोर्ड दिखाओ|डॅशबोर्ड दाखवा)$/iu.test(text);
}
export function joinVoiceSegments(segments){
  return segments.map(value=>String(value||"").trim()).filter(Boolean).join(" ").slice(0,500);
}

 // Interruption may stop playback only. It never submits a business command.
export function isVoiceInterrupt(value){
  const text=String(value||"").trim().replace(/[।.!?]+$/u,"").trim();
  const wake=extractWakePhrase(text);
  return wake.detected&&/^(?:stop|stop speaking|stop talking|रुको|रुक जाओ|थांब|थांबा)$/iu.test(wake.command);
}
export function voiceHelpQuery(value){
  const text=String(value||"").trim();
  const match=text.match(/^(?:ai help\s*:?\s+|help me with\s+|how (?:do|can|should) i\s+|how to\s+)(.+)$/iu);
  if(!match)return null;
  return text.length<=500?text:null;
}
export function canMonitorInterruption({enabled,visible,expired,speaking,recognizing,checking,localAvailable,blocked}){
  return Boolean(enabled&&visible&&!expired&&speaking&&!recognizing&&!checking&&localAvailable&&!blocked);
}

// Language hint from recognized text, not a multilingual acoustic recognizer.
// Hindi and Marathi share Devanagari; retain the chosen language when ambiguous.
export function detectVoiceLanguage(text,fallback="en-IN"){
 const s=String(text||"");
 if(!/\p{Script=Devanagari}/u.test(s))return /[a-z]/i.test(s)?"en-IN":fallback;
 if(/(?:मला|आहे|आहेत|दाखवा|सांगा|करा|कसे|किती|नाही|थांबा|पाहिजे)/u.test(s))return "mr-IN";
 if(/(?:मुझे|दिखाओ|बताओ|कैसे|कितना|कितने|नहीं|रुको|चाहिए|है|हैं)/u.test(s))return "hi-IN";
 return fallback==="mr-IN"?"mr-IN":"hi-IN";
}
export function isBareVoiceStop(value){
 return /^(?:stop|stop speaking|stop talking|रुको|रुक जाओ|थांब|थांबा)[।.!?]*$/iu.test(String(value||"").trim());
}
export const enhancedAudioConstraints={audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true,channelCount:1},video:false};
export function releaseAudioStream(stream){for(const track of stream?.getTracks?.()||[])track.stop();}
export async function prepareRecognitionAudio(mediaDevices,valid){
 if(!mediaDevices?.getUserMedia)throw Error("Enhanced microphone unavailable");
 const stream=await mediaDevices.getUserMedia(enhancedAudioConstraints);
 if(!valid()){releaseAudioStream(stream);return null;}
 const track=stream.getAudioTracks()[0];
 if(!track||track.readyState!=="live"){releaseAudioStream(stream);throw Error("No live microphone track");}
 return {stream,track};
}

// Navigation only. Product names, quantities and payment instructions are not inferred here.
export function isBillingWakeCommand(value){
 const wake=extractWakePhrase(value),text=String(wake.detected?wake.command:value||"").trim().replace(/[।.!?]+$/u,"").replace(/’/g,"'");
 return /^(?:bill|billing|(?:open|show|start|begin|do|let'?s (?:do|start)) (?:a )?(?:new )?(?:bill|billing)|बिल बनाओ|बिलिंग शुरू करो|बिलिंग चालू करा|बिल करा)$/iu.test(text);
}

// Resume rapidly after a normal recognizer stop, but never spin on a broken
// browser, missing microphone, or repeatedly ending local recognition service.
export function localRecognitionRestart({elapsedMs=0,rapidEnds=0,hadFinal=false}={}){
 const stable=hadFinal||elapsedMs>=2000;
 const failures=stable?0:Math.max(0,rapidEnds)+1;
 return {rapidEnds:failures,delayMs:failures===0?100:Math.min(1600,100*2**failures),stop:failures>=5};
}
