export const sakshAvailable=import.meta.env.VITE_SAKSH_ENABLED==="true";
const key="wineshop-dev-workspace-mode-v1";
export function getWorkspaceMode(){
  if(!sakshAvailable)return "normal";
  try{return localStorage.getItem(key)==="normal"?"normal":"saksh";}catch{return "saksh";}
}
export function setWorkspaceMode(mode){
  if(!sakshAvailable)return;
  try{localStorage.setItem(key,mode==="normal"?"normal":"saksh");}catch{}
}
