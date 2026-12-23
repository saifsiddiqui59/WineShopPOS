import {useState,useEffect} from "react";
export function activeTrial(saas){
  const status=String(saas.subscriptionStatus||"").toUpperCase();
  return saas.allowed===true&&(saas.isDemo||status==="TRIALING"||status==="TRIAL");
}
const hiddenTrials=new Set();
function trialKey(accountKey,expiresAt){
  const epoch=Date.parse(expiresAt||"");
  return "wsp_trial_dismissed_v3:"+String(accountKey||"unknown")+":"+(Number.isFinite(epoch)?epoch:"not-started");
}
function isDismissed(key){if(hiddenTrials.has(key))return true;try{return localStorage.getItem(key)==="1"||sessionStorage.getItem(key)==="1"}catch{return false}}
export default function TrialBanner({accountKey,expiresAt,now=Date.now()}){
  const key=trialKey(accountKey,expiresAt);
  const [dismissedKey,setDismissedKey]=useState(()=>isDismissed(key)?key:null);
  useEffect(()=>{if(isDismissed(key))setDismissedKey(key)},[key]);
  const dismiss=()=>{hiddenTrials.add(key);setDismissedKey(key);try{sessionStorage.setItem(key,"1")}catch{}try{localStorage.setItem(key,"1")}catch{}};
  const left=expiresAt?Date.parse(expiresAt)-now:null;
  const days=Math.ceil(left/86400000);
  const remaining=Number.isFinite(left)?left<=0?"Trial period ended":left<86400000?Math.ceil(left/3600000)+"h left":days+(days===1?" day left":" days left"):"Trial access";
  if(dismissedKey===key||isDismissed(key))return null;
  return <div className="wsp-trial-banner" data-testid="trial-banner">
    <span role="status"><strong>Demo trial</strong> · {remaining}</span>
    <button type="button" className="wsp-trial-dismiss" aria-label="Dismiss trial banner" onClick={dismiss}>Dismiss <span aria-hidden="true">×</span></button>
  </div>;
}
