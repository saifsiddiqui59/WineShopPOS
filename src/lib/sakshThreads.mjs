// In-memory, shop-scoped conversation state. Never store chat or credentials in localStorage.
export const MAX_THREADS=12;
export const MAX_TURNS=60;
export const makeThread=(id,title="New conversation")=>({id,title,turns:[],context:[],reportTopic:null,draft:"",view:"home",pending:false,edit:null});
export function patchThread(threads,id,patch){
  return threads.map(t=>t.id===id?{...t,...(typeof patch==="function"?patch(t):patch)}:t);
}
export function appendTurn(threads,id,turn){
  return patchThread(threads,id,t=>{
    const title=t.title==="New conversation"&&turn.role==="You"?turn.message.trim().slice(0,42)||t.title:t.title;
    return {title,turns:[...t.turns,turn].slice(-MAX_TURNS)};
  });
}
export function addCorrection(threads,id,originalId,corrected,newId){
  const thread=threads.find(t=>t.id===id);
  const original=thread?.turns.find(t=>t.id===originalId&&t.role==="Saksh");
  const text=String(corrected||"").trim();
  if(!original||!text||text===original.message||text.length>4000)return threads;
  return patchThread(appendTurn(threads,id,{id:newId,role:"You",message:text,kind:"correction",replyTo:originalId}),id,{edit:null});
}
