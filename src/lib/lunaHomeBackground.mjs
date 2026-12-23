// Original home design restored; migrate the retired brewery preference to ink.
export const BACKGROUND_KEY="luna-home-background-v2";
const choices=new Set(["ink","none"]);
export function readHomeBackground(storage){try{const value=storage.getItem(BACKGROUND_KEY);if(choices.has(value))return value;if(value==="brewery")return "ink";if(storage.getItem("saksh_home_ink_v1")==="off")return "none";}catch{}return "ink";}
export function saveHomeBackground(storage,value){if(!choices.has(value))return false;try{storage.setItem(BACKGROUND_KEY,value);return true;}catch{return false;}}
export function visibleHomeBackground({active,emptyHome,background,listening,voiceSession,liveBilling,voiceMode,pending,counterHasWork,showConcierge}){if(!active||!emptyHome||listening||voiceSession||liveBilling||pending||counterHasWork||voiceMode!=="off")return null;if(background==="ink"&&!showConcierge)return "ink";return null;}
