// Conservative two-frame agreement, not a calibrated probability or object count.
// A confirmed suggestion always becomes a reviewed draft, never a sale.
export function nextVisionSuggestion(previous,ranked,{minScore=0.65,margin=0.10,minPhotos=2}={}){
 const first=ranked?.[0],second=ranked?.[1];
 if(!first?.productId||!Number.isFinite(first.score)||first.score<minScore||first.photos<minPhotos||!second||!Number.isFinite(second.score)||first.score-second.score<margin)return {productId:null,frames:0,ready:false};
 const frames=previous?.productId===first.productId?Math.min(2,previous.frames+1):1;
 return {productId:first.productId,frames,ready:frames>=2};
}
export function validVisionSamples(samples,products,dimension){
 const active=new Set(products.filter(p=>p.active).map(p=>p.id));
 return samples.filter(s=>!s.shared&&active.has(s.productId)&&s.vector?.length===dimension&&Array.from(s.vector).every(Number.isFinite));
}
export function canContinueVoice({visible,expired,pending,reviewing,speaking,counterBusy}){
 return Boolean(visible&&!expired&&!pending&&!reviewing&&!speaking&&!counterBusy);
}
