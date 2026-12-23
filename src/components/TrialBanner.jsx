import {useEffect,useState} from "react";
export function activeTrial(saas){
  const status=String(saas.subscriptionStatus||"").toUpperCase();
  return saas.allowed===true&&(saas.isDemo||status==="TRIALING"||status==="TRIAL");
}
export default function TrialBanner({accountKey,expiresAt,now=Date.now()}){
  const key="wsp_trial_dismissed_v2:"+String(accountKey||"unknown")+":"+String(expiresAt||"not-started");
  const read=()=>{try{return localStorage.getItem(key)==="1"}catch{return false}};
  const [dismissed,setDismissed]=useState(read);
  useEffect(()=>{setDismissed(read())},[key]);
  const left=expiresAt?Date.parse(expiresAt)-now:null;
  const remaining=Number.isFinite(left)?left<=0?"Trial period ended":left<86400000?Math.ceil(left/3600000)+"h left":Math.ceil(left/86400000)+(Math.ceil(left/86400000)===1?" day left":" days left"):"Trial access";
  if(dismissed)return null;
  return <div className="wsp-trial-banner" role="status" data-testid="trial-banner">
    <span><strong>Demo trial</strong><span className="wsp-trial-separator"> · </span>{remaining}</span>
    <button type="button" aria-label="Dismiss trial banner" title="Dismiss trial banner" onClick={()=>{try{localStorage.setItem(key,"1")}catch{}setDismissed(true)}}>×</button>
  </div>;
}
