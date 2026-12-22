export function conciergeVisible({enabled,file,active,emptyHome,listening,voiceSession,voiceMode,liveBilling,pending,counterHasWork}){
  return Boolean(enabled&&file&&active&&emptyHome&&!listening&&!voiceSession&&voiceMode==="off"&&!liveBilling&&!pending&&!counterHasWork);
}
