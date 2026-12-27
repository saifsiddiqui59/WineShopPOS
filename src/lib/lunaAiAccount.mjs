const KEY="luna-ai-approval"; // also written by public/luna-connect.html
const url64=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");

/** True when the one-time Windows package (or Luna settings) opened the app to set up the shop's AI account. */
export const setupWanted=()=>new URLSearchParams(location.search).get("setup")==="ai";
export function endSetup(){
  sessionStorage.removeItem(KEY);
  history.replaceState(history.state,"",location.pathname+location.hash);
}
/** OpenRouter's approval page. The code it gives back is useless without the verifier, which stays in this tab. */
export async function approvalUrl(){
  const verifier=url64(crypto.getRandomValues(new Uint8Array(32)));
  const challenge=url64(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(verifier))));
  sessionStorage.setItem(KEY,JSON.stringify({verifier}));
  // The lowest possible spending limit: Luna asks for free models only.
  return "https://openrouter.ai/auth?"+new URLSearchParams({callback_url:location.origin+"/luna-connect.html",code_challenge:challenge,code_challenge_method:"S256",key_label:"Luna shop assistant",limit:"0.01"});
}
/** {verifier,code} when the owner has just come back from the approval page (given once), otherwise null. */
export function approvalAnswer(){
  const answer=JSON.parse(sessionStorage.getItem(KEY)||"null");
  if(!answer?.back)return null;
  sessionStorage.removeItem(KEY);
  return answer;
}
