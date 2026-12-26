// Speech to text for Luna's online hearing. Audio is passed on and never stored or logged.
export const MAX_AUDIO=400_000;
const PER_MINUTE=30,recent=new Map();
// shortcut: per server instance only, add a database counter if several shops use this.
export function allowSpeech(userId,now=Date.now()){
 const times=(recent.get(userId)||[]).filter(t=>t>now-60000);
 if(times.length>=PER_MINUTE){recent.set(userId,times);return false;}
 times.push(now);recent.set(userId,times);
 if(recent.size>1000)recent.delete(recent.keys().next().value);
 return true;
}
export function validWav(bytes){
 const text=(at)=>String.fromCharCode(...bytes.slice(at,at+4));
 return bytes.length>44&&bytes.length<=MAX_AUDIO&&text(0)==="RIFF"&&text(8)==="WAVE";
}
// Indian-English counters mix Hindi freely, and the Hindi setting also writes
// clear English as English. The English setting loses the Hindi words.
export const speechLanguage=lang=>({"mr-IN":"mr","en-US":"en"})[lang]||"hi";
// No product names are sent as a hint: in tests a hint made the recogniser
// write brand names into unrelated speech.
export async function transcribe(bytes,lang,key,send){
 const form=new FormData();
 form.append("file",new Blob([bytes],{type:"audio/wav"}),"speech.wav");
 form.append("model","whisper-large-v3-turbo");form.append("language",speechLanguage(lang));form.append("response_format","verbose_json");form.append("temperature","0");
 const r=await send("https://api.groq.com/openai/v1/audio/transcriptions",{method:"POST",headers:{Authorization:"Bearer "+key},body:form});
 if(!r.ok)throw Object.assign(Error("Speech provider "+r.status),{status:r.status});
 return readTranscript(await r.json());
}
export function readTranscript(data){
 const parts=(Array.isArray(data?.segments)?data.segments:[]).filter(s=>!(s.no_speech_prob>0.6)&&s.avg_logprob>=-0.8&&!(s.compression_ratio>2.4));
 const text=parts.map(s=>String(s.text||"").trim()).join(" ").trim().slice(0,500);
 return {text,confidence:text?Math.round(Math.exp(Math.min(...parts.map(s=>s.avg_logprob)))*100)/100:null};
}
