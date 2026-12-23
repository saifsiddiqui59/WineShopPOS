// Only finished, reviewed video files served with the application.
export const LUNA_CINEMATIC_ASSET=Object.freeze({poster:"/saksh-assets/luna-concierge-poster.webp",webm:"/saksh-assets/luna-concierge-entrance.webm",mp4:"/saksh-assets/luna-concierge-entrance.mp4"});
export function cinematicEligible({enabled=false,hasLocalModel=false,homeIdle=false}={}){return enabled&&!hasLocalModel&&homeIdle;}
export function shouldPlayEntrance({reducedMotion=false,alreadyPlayed=false,visible=true}={}){return !reducedMotion&&!alreadyPlayed&&visible;}
