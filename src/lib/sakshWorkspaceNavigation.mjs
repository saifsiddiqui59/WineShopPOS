// Navigation only; never interprets execution or changes field values.
const aliases={"bill":"billing","billing":"billing","billing draft":"billing","bill draft":"billing","purchase":"purchaseSheet","purchase draft":"purchaseSheet","purchase sheet":"purchaseSheet","purchase receiving":"purchaseSheet","products":"productSheet","product entry":"productSheet","product draft":"productSheet","product sheet":"productSheet","product entry sheet":"productSheet","expense":"expenses","expenses":"expenses","expense draft":"expenses","expense form":"expenses","stock count":"countSheet","physical count":"countSheet","count draft":"countSheet","stock count draft":"countSheet","payroll":"payrollSheet","payroll draft":"payrollSheet","salary draft":"payrollSheet","purchase order":"orderSheet","purchase order draft":"orderSheet","order draft":"orderSheet","chat":"home","dashboard":"dashboard","inventory":"inventory"};
export function workspaceNavigation(raw){
 const s=String(raw||"").trim().toLowerCase().replace(/^hey\s+saksh[,! ]+/i,"").replace(/[.!?।]+$/u,"").replace(/\s+/g," ");
 const m=s.match(/^(?:please )?(?:resume|switch to|back to|return to|go back to|continue with)\s+(?:the |my )?(.+)$/u)||s.match(/^open (?:the |my )?((?:purchase|product|billing|bill|expense|stock count|payroll|purchase order|order) (?:draft|sheet|form))$/u);
 return m&&Object.hasOwn(aliases,m[1])?aliases[m[1]]:null;
}
export const editableWorkspaceView=view=>["purchaseSheet","productSheet","countSheet","payrollSheet","orderSheet","expenses","purchaseReview"].includes(view);
export function voiceWorkspaceView(session,thread){return session?.id===thread?.id&&session.targetView?session.targetView:thread?.view;}

export const continuousVoiceViews=new Set(["billing","purchaseSheet","productSheet","countSheet","payrollSheet","orderSheet","expenses"]);
export function retargetVoice(session,view){
 if(!session||!continuousVoiceViews.has(view))return false;
 session.targetView=view;session.productTarget=view==="productSheet";session.purchaseTarget=view==="purchaseSheet";return true;
}
