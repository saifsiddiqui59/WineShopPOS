// Incremental UTF-8 decoding shared by the DEV edge function and browser.
export async function* readLines(body){
  if(!body)throw Error("Streaming response unavailable");
  const reader=body.getReader(),decoder=new TextDecoder();
  let buffer="",ended=false;
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done){ended=true;buffer+=decoder.decode();break;}
      buffer+=decoder.decode(value,{stream:true});
      let index;
      while((index=buffer.indexOf("\n"))>=0){
        const line=buffer.slice(0,index).replace(/\r$/,"");buffer=buffer.slice(index+1);yield line;
      }
      if(buffer.length>65536)throw Error("Streaming frame too large");
    }
    if(buffer.trim())yield buffer.replace(/\r$/,"");
  }finally{
    if(!ended)await reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
}
export async function* providerTextDeltas(body){
  let complete=false;
  for await(const line of readLines(body)){
    if(!line.startsWith("data:"))continue;
    const payload=line.slice(5).trim();
    if(payload==="[DONE]"){complete=true;break;}
    if(!payload)continue;
    const event=JSON.parse(payload);
    if(event.error)throw Error("Provider stream failed");
    const choice=event.choices?.[0];
    if(choice?.delta?.tool_calls?.length)throw Error("Unexpected tool call");
    if(choice?.finish_reason==="stop")complete=true;
    if(choice?.finish_reason&&choice.finish_reason!=="stop")throw Error("Incomplete provider reply");
    if(typeof choice?.delta?.content==="string"&&choice.delta.content)yield choice.delta.content;
  }
  if(!complete)throw Error("Provider stream ended without completion");
}
export function splitSpeakable(text,flush=false){
  const phrases=[];
  let rest=String(text||"");
  while(rest){
    const end=rest.search(/[.!?।](?:\s|$)|\n/u);
    if(end>=0){const phrase=rest.slice(0,end+1).trim();if(phrase)phrases.push(phrase);rest=rest.slice(end+1).trimStart();continue;}
    if(rest.length>=160){
      const cut=rest.lastIndexOf(" ",140);
      if(cut>40){phrases.push(rest.slice(0,cut).trim());rest=rest.slice(cut+1);continue;}
    }
    break;
  }
  if(flush&&rest.trim()){phrases.push(rest.trim());rest="";}
  return {phrases,rest};
}
