// Navigation only; never interprets execution or changes field values.
const aliases={"bill":"billing","billing":"billing","billing draft":"billing","bill draft":"billing","purchase":"purchaseSheet","purchase draft":"purchaseSheet","purchase sheet":"purchaseSheet","purchase receiving":"purchaseSheet","products":"productSheet","product entry":"productSheet","product draft":"productSheet","product sheet":"productSheet","product entry sheet":"productSheet","expense":"expenses","expenses":"expenses","expense draft":"expenses","expense form":"expenses","stock count":"countSheet","physical count":"countSheet","count draft":"countSheet","stock count draft":"countSheet","payroll":"payrollSheet","payroll draft":"payrollSheet","salary draft":"payrollSheet","purchase order":"orderSheet","purchase order draft":"orderSheet","order draft":"orderSheet","chat":"home","dashboard":"dashboard","inventory":"inventory"};
// Only complete, explicit navigation phrases are accepted. Never translate
// an approval, a quantity, a product name or a payment instruction.
const localNavigationGroups={
 billing:["बिलिंग पर वापस जाओ","बिलिंग खोलो","बिलिंगवर परत जा","बिलिंग उघडा","billing par wapas jao","billing kholo","billing var parat ja"],
 purchaseSheet:["खरीद का ड्राफ्ट खोलो","खरीद पर वापस जाओ","पर्चेज ड्राफ्ट खोलो","खरेदीचा ड्राफ्ट उघडा","खरेदीवर परत जा","purchase draft kholo","purchase draft ughada"],
 productSheet:["प्रोडक्ट एंट्री खोलो","प्रोडक्ट ड्राफ्ट खोलो","प्रोडक्ट एंट्री उघडा","प्रोडक्ट ड्राफ्ट उघडा","product entry kholo","product entry ughada"],
 expenses:["खर्च का फॉर्म खोलो","खर्च का ड्राफ्ट खोलो","खर्चाचा फॉर्म उघडा","खर्चाचा ड्राफ्ट उघडा","expense form kholo","expense form ughada"],
 countSheet:["स्टॉक काउंट का ड्राफ्ट खोलो","स्टॉक काउंट ड्राफ्ट खोलो","स्टॉक काउंटचा ड्राफ्ट उघडा","stock count draft kholo","stock count draft ughada"],
 payrollSheet:["पेरोल ड्राफ्ट खोलो","सैलरी ड्राफ्ट खोलो","पगाराचा ड्राफ्ट उघडा","पेरोल ड्राफ्ट उघडा","payroll draft kholo","payroll draft ughada"],
 orderSheet:["पर्चेज ऑर्डर ड्राफ्ट खोलो","खरीद ऑर्डर का ड्राफ्ट खोलो","खरेदी ऑर्डरचा ड्राफ्ट उघडा","purchase order draft kholo","purchase order draft ughada"],
 dashboard:["डैशबोर्ड खोलो","डॅशबोर्ड उघडा","dashboard kholo","dashboard ughada"],
 inventory:["स्टॉक दिखाओ","इन्वेंटरी खोलो","स्टॉक दाखवा","इन्व्हेंटरी उघडा","inventory kholo","inventory ughada"],
 home:["चैट पर वापस जाओ","चॅटवर परत जा","chat par wapas jao","chat var parat ja"]
};
const localNavigation=new Map(Object.entries(localNavigationGroups).flatMap(([view,phrases])=>phrases.map(p=>[p.normalize("NFKC"),view])));
export const navigationPhrases=()=>[...localNavigation.keys()];
export function workspaceNavigation(raw){
 const s=String(raw||"").normalize("NFKC").trim().toLowerCase().replace(/^(?:hey|हे|हेय)\s+(?:luna|loona|लूना|लुना|saksh|saaksh|साक्ष|सक्ष|साक्श)[\s,।.!?]+/iu,"").replace(/[.!?।]+$/u,"").replace(/\s+/g," ").trim();
 const local=s.replace(/^(?:कृपया|please)\s+/iu,"");
 if(localNavigation.has(local))return localNavigation.get(local);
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
