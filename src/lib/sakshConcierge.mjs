export function conciergeVisible({enabled,file,assetAvailable=false,active,emptyHome,listening,voiceSession,voiceMode,liveBilling,pending,counterHasWork}){
  return Boolean(enabled&&(file||assetAvailable)&&active&&emptyHome&&!listening&&!voiceSession&&voiceMode==="off"&&!liveBilling&&!pending&&!counterHasWork);
}

export const SAKSH_CONCIERGE_ASSET = "/saksh-assets/concierge-cat-v1.glb";
