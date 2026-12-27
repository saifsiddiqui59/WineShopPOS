const url64=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const random=()=>url64(crypto.getRandomValues(new Uint8Array(32)));
const WAIT=10*60_000; // OpenRouter's code is valid for 10 minutes

/** OpenRouter's approval page. The code it gives back is useless without the verifier, which stays in this tab. */
export async function approvalRequest(origin){
  const verifier=random(),state=random();
  const challenge=url64(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(verifier))));
  // The lowest possible spending limit: Luna asks for free models only.
  const ask={callback_url:origin+"/luna-connect.html",code_challenge:challenge,code_challenge_method:"S256",state,key_label:"Luna shop assistant",limit:"0.01"};
  return {verifier,state,url:"https://openrouter.ai/auth?"+new URLSearchParams(ask)};
}

let waiting;
/**
 * Opens the approval page in a new tab, so that an open bill stays as it is, and waits for luna-connect.html
 * to pass the code on. `send(code,verifier)` gives them to the server, the only place that sees the key.
 */
export async function connectAccount(send){
  waiting?.abort();
  const attempt=waiting=new AbortController();
  const tab=window.open("","_blank");
  if(!tab)throw Error("The browser blocked the approval page. Allow pop-ups for this site and press Connect again.");
  tab.opener=null;
  const {url,state,verifier}=await approvalRequest(location.origin);
  const channel=new BroadcastChannel("luna-connect");
  try{
    const code=await new Promise((resolve,reject)=>{
      channel.onmessage=e=>{if(e.data?.state===state&&e.data.code)resolve(e.data.code);};
      attempt.signal.onabort=()=>reject(Error("Started again."));
      setTimeout(()=>reject(Error("There was no approval within 10 minutes. Press Connect to try again.")),WAIT);
      tab.location=url;
    });
    await send(code,verifier);
    channel.postMessage({state,result:"Connected. You can close this tab and go back to Luna."});
  }catch(e){channel.postMessage({state,result:"Not connected. "+e.message});throw e;}
  finally{channel.close();}
}
