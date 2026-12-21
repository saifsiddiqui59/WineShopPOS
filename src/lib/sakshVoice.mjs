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
