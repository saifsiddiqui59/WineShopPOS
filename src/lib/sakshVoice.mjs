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
