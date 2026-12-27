// A shop's own free OpenRouter account. Its key is stored locked, tied to the shop, and only opened here.
const bytes=text=>new TextEncoder().encode(text);
const toText=data=>btoa(String.fromCharCode(...data)),fromText=text=>Uint8Array.from(atob(text),c=>c.charCodeAt(0));
async function lock(secret){
  if(!secret)throw Error("No server secret.");
  const base=await crypto.subtle.importKey("raw",bytes(secret),"HKDF",false,["deriveKey"]);
  return crypto.subtle.deriveKey({name:"HKDF",hash:"SHA-256",salt:new Uint8Array(32),info:bytes("luna shop ai account v1")},base,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
}
export async function lockKey(key,secret,shop){
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const locked=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:bytes(shop)},await lock(secret),bytes(key));
  return toText(iv)+"."+toText(new Uint8Array(locked));
}
/** The key, or null when it was locked for another shop, changed, or locked with an older secret. */
export async function openKey(locked,secret,shop){
  try{
    const [iv,data]=locked.split(".").map(fromText);
    return new TextDecoder().decode(await crypto.subtle.decrypt({name:"AES-GCM",iv,additionalData:bytes(shop)},await lock(secret),data));
  }catch{return null;}
}
/** Swaps the one-time code from OpenRouter's approval page for a key, or null when OpenRouter refuses it. */
export async function exchangeCode(code,verifier,send){
  if(typeof code!=="string"||!code||code.length>4096||!/^[\w-]{43,128}$/.test(verifier||""))return null;
  const r=await send("https://openrouter.ai/api/v1/auth/keys",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({code,code_verifier:verifier,code_challenge_method:"S256"})});
  const key=r.ok?(await r.json().catch(()=>null))?.key:null;
  return typeof key==="string"&&/^sk-or-[\w-]{20,200}$/.test(key)?key:null;
}
