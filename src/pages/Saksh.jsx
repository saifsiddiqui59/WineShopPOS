import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { conciergeVisible } from "../lib/sakshConcierge.mjs";
import { suggestedPrompts } from "../lib/lunaSuggestions.mjs";
// Avatar experiments are suspended. Keep their source for archival reference only.
const CONCIERGE_PREVIEW=false;
const ConciergePreview=lazy(()=>import("../components/SakshConciergePreview").catch(()=>({default:()=>null})));
import { ArrowUp, ChevronDown, CircleHelp, LayoutGrid, Mic, MicOff, PanelLeftClose, PanelLeftOpen, Plus, Search, Settings2, SquarePen, X } from "lucide-react";
import {lazyPage} from "../lib/lazyPage";
import {EXTRA_VIEWS,extraView,approvedIntentCommand} from "../../supabase/functions/saksh-dev/intent.mjs";
import { useAuth } from "../context/AuthContext";
import { useScanner } from "../context/ScannerContext";
import POS from "./POS";
import OwnerCenter from "./OwnerCenter";
import PurchasePlanner from "./PurchasePlanner";
import SakshPurchaseWorkspace from "../components/SakshPurchaseWorkspace";
import SakshWorkspaceSend from "../components/SakshWorkspaceSend";
import {isExpenseFieldText,enqueueExpenseCommand} from "../lib/sakshExpenseText.mjs";
import {workspaceNavigation,editableWorkspaceView,voiceWorkspaceView,continuousVoiceViews,retargetVoice} from "../lib/sakshWorkspaceNavigation.mjs";
import SakshExtraSheet from "../components/SakshExtraSheet";
import {extraKinds,extraStart,newExtraSheet,extraText,extraIssues,payrollData} from "../lib/sakshExtraSheets.mjs";
import SakshCountWorkspace from "../components/SakshCountWorkspace";
import {isCountStart,newCountWorkspace,applyCountText,scanCountDraft,isCountFieldText} from "../lib/sakshCountWorkspace.mjs";
import SakshWorkspaceInputPreview from "../components/SakshWorkspaceInputPreview";
import {submitWorkspaceInput,currentWorkspaceInput,lastWorkspaceInput,isWorkspaceRecall,lastWorkspaceReceipt,isExpenseStart} from "../lib/sakshWorkspaceInput.mjs";
import {newProductWorkspace,isProductStart,updateProductRows,applyProductText,flagProductInstruction,acknowledgeProductInstruction} from "../lib/sakshProductWorkspace.mjs";
import {undoWorkspace} from "../lib/sakshWorkspace.mjs";
import {purchaseRecoveryKey,tabRecoveryId,recoverySnapshot,restoreRecovery,reviewRecoveryKey,validReviewBackup,retiredDraftIds,retireDraft,preferredRecoveredView} from "../lib/sakshPurchaseRecovery.mjs";
import {saveOfflinePurchaseDraft,loadOfflinePurchaseDraft,removeOfflinePurchaseDraft} from "../lib/offlinePurchaseDraft";
import {newWorkspace,isPurchaseStart,applyPurchaseText,addRows,newPurchaseRow,selectProduct,matchProduct,flagPurchaseInstruction} from "../lib/sakshWorkspace.mjs";
const PurchaseReceiving=lazyPage(()=>import("./Purchases"));
import OwnerTelegram from "./OwnerTelegram";
import OwnerStaff from "./OwnerStaff";
import OwnerPayroll from "./OwnerPayroll";
import Expenses from "./Expenses";
import OwnerProfit from "./OwnerProfit";
import {localNaturalCommand,correctedReadRequest,isAutomaticReadOnly,requiresLocalFinancialReview,summarizeInventory} from "../lib/sakshNatural.mjs";
import VisionCameraWall from "./VisionCameraWall";
import VisionCameras from "./VisionCameras";
import {parseFinanceDraft,formatFinanceDraft,reportIntent} from "../lib/sakshFinance.mjs";
import {indiaDateKey,indiaPeriodRange} from "../lib/businessDate";
import {historyKey,loadHistory,saveHistory,clearHistory} from "../lib/sakshHistory.mjs";
import {useShop} from "../context/ShopContext";
import {operationIntent,findStockProduct,validateLoss} from "../lib/sakshOperations.mjs";
import {supabase} from "../lib/supabase";
import {purchaseDraftRows,formatPurchaseDraft,parsePurchaseDraft,telegramDraft} from "../lib/sakshPurchase.mjs";
import {purchaseSummaryLines} from "../lib/purchasePlan";
import "./saksh.css";
import SakshInkBackground from "../components/SakshInkBackground";
import {readHomeBackground,saveHomeBackground,visibleHomeBackground} from "../lib/lunaHomeBackground.mjs";
import SakshUsage from "../components/SakshUsage";
import {mergeGroqUsage} from "../../supabase/functions/saksh-dev/usage.mjs";
import {quotaCacheKey,loadQuota,saveQuota} from "../lib/sakshQuotaCache.mjs";
import {parseBillDraft,formatBillDraft} from "../lib/sakshBillDraft.mjs";
import {emptyLiveBill,reviseLiveBill,resolveLiveBill,matchingLiveProducts,chooseLiveBillProduct,editLiveBillQuantity,keepPreviousLiveBill,isLiveBillInstruction,renewLiveVoiceDeadline,pendingVoiceCorrection,previewLiveBill,counterBillInstruction,isLiveBillUndo,isLiveBillCancel,recordLiveBillEdit,undoLiveBill,removeLiveBillRow,liveBillSummary,reviewLiveBillSpeech,isCounterSmallTalk} from "../lib/sakshLiveBill.mjs";
import {catalogueBillKey,billingAliasKey,readBillingAliases,setBillingAlias,prepareBillCatalogue,suggestBillProducts} from "../lib/sakshBillDraft.mjs";
import {riskCountRequest,extractWakePhrase,isBillingWakeCommand,voiceFinal,canAutoSubmitVoice,joinVoiceSegments,isVoiceInterrupt,voiceHelpQuery,canMonitorInterruption,detectVoiceLanguage,isBareVoiceStop,prepareRecognitionAudio,releaseAudioStream,localRecognitionRestart,catalogueSpeechHints,configureSpeechHints,reusableMicrophone,microphoneHealth,observeMicrophone,microphoneLevel,hasCounterWake,incompleteBillingFinal,joinBillingFinal,BILLING_FRAGMENT_MS,localMicStartWatchdog,pickReplyVoice} from "../lib/sakshVoice.mjs";
import {applyCounterCommand,followCounter} from "../lib/lunaCounter.mjs";
import {countToday,onlineRecognition} from "../lib/lunaOnlineSpeech.mjs";
import {readLines,splitSpeakable} from "../../supabase/functions/saksh-dev/voiceStream.mjs";
import {canContinueVoice} from "../lib/sakshCounterVision.mjs";
const LocalCounterVision=lazyPage(()=>import("../components/vision/SakshCounterVision"));
const ProductPhotos=lazyPage(()=>import("./VisionProductPhotos"));
import {makeThread,patchThread,appendTurn,addCorrection,MAX_THREADS} from "../lib/sakshThreads.mjs";
import {requestContext,addContextExchange,cleanContext,safeReportTopic,followupReport,validContextId} from "../../supabase/functions/saksh-dev/context.mjs";

const StockCountWorkspace=lazyPage(()=>import("./StockCount"));
const EXTRA_COMPONENTS={
 "products":lazyPage(()=>import("./Products")),"receive stock":lazyPage(()=>import("./Purchases")),
 "purchase orders":lazyPage(()=>import("./Procurement")),"suppliers":lazyPage(()=>import("./Suppliers")),
 "bills":lazyPage(()=>import("./Sales")),"returns":lazyPage(()=>import("./Returns")),"shifts":lazyPage(()=>import("./Shifts")),
 "physical count":StockCountWorkspace,"risk count":StockCountWorkspace,"transfers":lazyPage(()=>import("./Transfers")),
 "approvals":lazyPage(()=>import("./Approvals")),"daily closing":lazyPage(()=>import("./BusinessDayClose")),
 "reports":lazyPage(()=>import("./ReportsConsolidated")),"invoice profit":lazyPage(()=>import("./OwnerInvoiceProfit")),
 "stock health":lazyPage(()=>import("./InventoryIntelligence")),"excise register":lazyPage(()=>import("./ExciseRegister")),
 "saved invoices":lazyPage(()=>import("./InvoiceInbox")),"users":lazyPage(()=>import("./Users")),"audit history":lazyPage(()=>import("./Audit"))
};
const ProductEntry=lazyPage(()=>import("./BulkProductImport"));
const WORKSPACES={"risk count":"Risk-based stock count",payrollSheet:"Payroll draft",orderSheet:"Purchase order draft",countSheet:"Physical count draft",productSheet:"Add products",purchaseSheet:"New purchase",purchaseReview:"Purchase review",billing:"Billing",dashboard:"Dashboard",inventory:"Inventory",purchasing:"Purchase planner",telegram:"Telegram",staff:"Staff",payroll:"Payroll",expenses:"Expenses",profit:"Profit",cameras:"Cameras",cameraSetup:"Camera setup",productPhotos:"Product photos",...EXTRA_VIEWS};
const DEV = "https://juhcypzoacauzmtzqnwd.supabase.co";
const LANGS = {"en-IN":"English (India)","en-US":"English (US)","hi-IN":"हिन्दी","mr-IN":"मराठी"};
const tidy = value => String(value||"").trim().replace(/[।.!?]+$/u,"").trim();
export function parseSakshCommand(raw) {
  const text=tidy(raw).replace(/^hey\s+(?:luna|saksh)[,! ]*/i,"").trim();
  if(/^(?:show (?:the )?dashboard|dashboard|डैशबोर्ड दिखाओ|डॅशबोर्ड दाखवा)$/iu.test(text))return {type:"dashboard"};
  if(/^(?:start billing|open billing|billing|new bill|बिल बनाओ|बिलिंग शुरू करो|बिल सुरू करा)$/iu.test(text))return {type:"billing"};
  const search=text.match(/^(?:search(?: for)?|find)\s+(.+)$/iu);
  if(search)return {type:"search",query:search[1]};
  const add=text.match(/^add\s+(?:one\s+|1\s+)?(.+)$/iu);
  if(add)return {type:"add",query:add[1]};
  if(/^(?:cash|cash payment|payment cash|नकद|रोख)$/iu.test(text))return {type:"payment",method:"CASH"};
  if(/^(?:upi|upi payment|payment upi|यूपीआई)$/iu.test(text))return {type:"payment",method:"UPI"};
  if(/^(?:card|card payment|payment card|कार्ड)$/iu.test(text))return {type:"payment",method:"CARD"};
  if(/^(?:complete (?:sale|bill)|confirm payment|finish bill|print bill|print receipt|बिल पूरा करो|बिल पूर्ण करा)$/iu.test(text))return {type:"review"};
  return {type:"unknown"};
}
export default function Saksh({active=true,onCounterState=null,activity=null}){
  const {session,profile}=useAuth();
  if(String(import.meta.env.VITE_SUPABASE_URL||"").replace(/\/$/,"")!==DEV||profile?.role!=="ADMIN")return null;
  return <SakshWorkspace key={session?.user?.id+":"+profile?.shop_id} active={active} onCounterState={onCounterState} activity={activity}/>;
}
function SakshWorkspace({active,onCounterState,activity}){
  const {session,profile,access}=useAuth();
  const {lastScan}=useScanner();
  const {products,suppliers,categories,inventory,sales,purchases,getStock,loadingData,dataError,stockSyncStatus,adjustStock}=useShop();
  const aliasKey=billingAliasKey(session?.user?.id,profile?.shop_id);
  const [billingAliases,setBillingAliases]=useState([]);
  const [localAliases]=useState(()=>readBillingAliases(window.localStorage,aliasKey));
  const [aliasText,setAliasText]=useState("");
  const [aliasProduct,setAliasProduct]=useState("");
  const [aliasNotice,setAliasNotice]=useState("");
  const [aliasReady,setAliasReady]=useState(false);
  const [aliasBusy,setAliasBusy]=useState(false);
  const [rememberAliasRow,setRememberAliasRow]=useState("");
  const aliasLock=useRef(false);
  async function refreshAliases(){
    const {data,error}=await supabase.from("saksh_billing_aliases").select("name,product_id").eq("shop_id",profile.shop_id).order("name").limit(201);
    if(error)throw error;
    if(data.length>200)throw Error("Too many shared aliases; contact an administrator.");
    setBillingAliases(data.map(r=>({name:r.name,productId:r.product_id})));setAliasReady(true);
  }
  useEffect(()=>{
    let alive=true;
    supabase.from("saksh_billing_aliases").select("name,product_id").eq("shop_id",profile.shop_id).order("name").limit(201).then(({data,error})=>{
      if(!alive)return;
      if(error||!data||data.length>200){setAliasNotice("Shared short names unavailable. Exact catalogue matching still works.");return;}
      setBillingAliases(data.map(r=>({name:r.name,productId:r.product_id})));setAliasReady(true);
    });
    return()=>{alive=false;};
  },[profile.shop_id]);
  async function syncAliases(){
    if(aliasLock.current)return;
    aliasLock.current=true;setAliasBusy(true);
    try{await refreshAliases();setAliasNotice("Shared shop short names refreshed.");}
    catch(e){setAliasNotice("Could not refresh shared short names: "+e.message);}
    finally{aliasLock.current=false;setAliasBusy(false);}
  }
  async function rememberBillingName(raw,product){
    if(!aliasReady||aliasLock.current)return false;
    const next=setBillingAlias(billingAliases,raw,product,products);
    if(!next){setAliasNotice("Choose a distinct short name and an active catalogue product.");return false;}
    const a=next[next.length-1],existing=billingAliases.find(x=>x.name===a.name);
    if(existing){setAliasNotice(existing.productId===a.productId?"Already saved for this shop.":"This short name is already assigned. Remove it explicitly before reassigning.");return existing.productId===a.productId;}
    aliasLock.current=true;setAliasBusy(true);
    try{
      const {error}=await supabase.from("saksh_billing_aliases").insert({shop_id:profile.shop_id,name:a.name,product_id:a.productId});
      if(error)throw error;
      await refreshAliases();setAliasNotice("Short name saved for this shop across devices.");return true;
    }catch(e){setAliasNotice("Save not confirmed: "+e.message+". Refresh before retrying.");return false;}
    finally{aliasLock.current=false;setAliasBusy(false);}
  }
  async function removeBillingName(a){
    if(!aliasReady||aliasLock.current||!window.confirm("Remove this shared short name for all devices in this shop?"))return;
    aliasLock.current=true;setAliasBusy(true);
    try{
      const {error}=await supabase.from("saksh_billing_aliases").delete().eq("shop_id",profile.shop_id).eq("name",a.name).eq("product_id",a.productId);
      if(error)throw error;
      await refreshAliases();setAliasNotice("Shared short names refreshed.");
    }catch(e){setAliasNotice("Removal not confirmed: "+e.message);}
    finally{aliasLock.current=false;setAliasBusy(false);}
  }
  const lossPending=useRef(null);
  const archiveKey=historyKey(session?.user?.id,profile?.shop_id);
  const [initialArchive]=useState(()=>{try{return loadHistory(window.localStorage,archiveKey);}catch{return null;}});
  const [retainHistory,setRetainHistory]=useState(Boolean(initialArchive));
  const [historyNotice,setHistoryNotice]=useState("");
  const [workspaceSessionId]=useState(()=>crypto.randomUUID());
  const [threads,setThreads]=useState(()=>initialArchive?.threads?.map(t=>validContextId(t.id)?t:{...t,id:crypto.randomUUID()})||[makeThread(crypto.randomUUID(),"Counter")]);
  const threadsRef=useRef(threads);threadsRef.current=threads;
  function aiContext(id,mode){return requestContext(workspaceSessionId,id,threadsRef.current.find(t=>t.id===id)?.context,mode);}
  function rememberExchange(id,mode,question,answer){patch(id,t=>({context:addContextExchange(t.context,mode,question,answer)}));}
  const [activeId,setActiveId]=useState(()=>initialArchive?.activeId||threads[0].id);
  useEffect(()=>{
    if(!retainHistory)return;
    if(!saveHistory(window.localStorage,archiveKey,threads,activeId))setHistoryNotice("Device history could not be saved.");
  },[retainHistory,archiveKey,threads,activeId]);
  function toggleHistory(on){
    if(on&&!window.confirm("Save conversation text on this device for up to 7 days? It is not encrypted; do not use on a shared counter or include customer, payroll or payment information. Restored messages cannot execute old drafts."))return;
    setRetainHistory(on);
    if(!on){clearHistory(window.localStorage,archiveKey);setHistoryNotice("Saved device history removed.");}
    else setHistoryNotice("Device history enabled. Only conversation text is retained.");
  }
  const [recoveryKey]=useState(()=>{try{return purchaseRecoveryKey(session?.user?.id,profile?.shop_id,tabRecoveryId(window.sessionStorage,()=>crypto.randomUUID()));}catch{return null;}});
  const [recoveryReady,setRecoveryReady]=useState(!recoveryKey);
  const [recoveryWritable,setRecoveryWritable]=useState(Boolean(recoveryKey));
  const [recoveryNotice,setRecoveryNotice]=useState("");
  const recoveryWrites=useRef(Promise.resolve());
  const recoveryFingerprint=useRef(null);
  const reviewPreparing=useRef(new Set());
  const activeRef=useRef(activeId);
  useEffect(()=>{
    if(!recoveryKey)return;let alive=true;
    (async()=>{try{
      const stored=await loadOfflinePurchaseDraft(recoveryKey);
      const restored=restoreRecovery(stored?.payload);
      const recovered=[];let unavailable=0;
      const retired=retiredDraftIds(window.sessionStorage,recoveryKey);
      for(const {threadId,title,sheet,review} of restored?.sheets||[]){
        if(retired.has(sheet.id))continue;
        if(review){
          const backup=await loadOfflinePurchaseDraft(reviewRecoveryKey(recoveryKey,sheet.id));
          if(!validReviewBackup(backup?.payload,sheet.id)){unavailable++;continue;}
          recovered.push({...makeThread(threadId,title||"Recovered purchase review"),view:"purchaseReview",purchaseSheet:{...sheet,status:"review"},receivingPayload:backup.payload,receivingRestored:true});
        }else recovered.push({...makeThread(threadId,title||"Recovered purchase"),view:"purchaseSheet",purchaseSheet:sheet});
      }
      const recoveredBills={};
      for(const {threadId,title,view,sheet} of restored?.localSheets||[]){
        if(retired.has(sheet.id))continue;
        const target=view==="billingRecovery"?"billing":view==="expenseSheet"?"expenses":view;
        const existing=recovered.find(t=>t.id===threadId);
        if(existing)existing[view]=sheet;
        else recovered.push({...makeThread(threadId,title||"Recovered draft"),view:target,[view]:sheet});
        if(view==="billingRecovery")recoveredBills[threadId]={rows:sheet.rows,revision:sheet.revision,status:"ready",recoveryId:sheet.id,recovered:true,notice:"Recovered bill. Check that it is not already in the cart or sales history."};
      }
      const savedActive=recovered.find(t=>t.id===restored?.activeId);
      if(savedActive)savedActive.view=preferredRecoveredView(savedActive,restored.activeView);
      if(!alive)return;
      if(Object.keys(recoveredBills).length){liveBillsRef.current={...liveBillsRef.current,...recoveredBills};setLiveBills(liveBillsRef.current);}
      if(recovered.length){
        setThreads(old=>[...recovered.map(t=>{const existing=old.find(o=>o.id===t.id);return existing?{...existing,...t,turns:existing.turns,context:existing.context}:t;}),...old.filter(t=>!recovered.some(r=>r.id===t.id))].slice(0,12));
        const first=recovered.find(t=>t.id===restored?.activeId)||recovered[0];
        activeRef.current=first.id;setActiveId(first.id);
        setRecoveryNotice("Unfinished draft restored. Verify it before proceeding.");
      }
      if(unavailable){setRecoveryWritable(false);setRecoveryNotice("A saved receiving review is unavailable. Check existing receipts before re-entering the purchase. Other saved records were preserved.");}
      else if(stored&&!restored)await removeOfflinePurchaseDraft(recoveryKey);
    }catch{if(alive){setRecoveryWritable(false);setRecoveryNotice("Encrypted purchase recovery unavailable. Existing records preserved. Keep this tab open.");}}
    finally{if(alive)setRecoveryReady(true);}})();
    return()=>{alive=false;};
  },[recoveryKey]);
  useEffect(()=>{
    if(!recoveryReady||!recoveryKey||!recoveryWritable)return;
    const snapshot=recoverySnapshot(threads,activeId),fingerprint=JSON.stringify([snapshot.activeId,snapshot.activeView,snapshot.sheets,snapshot.localSheets]);
    if(fingerprint===recoveryFingerprint.current)return;
    recoveryFingerprint.current=fingerprint;
    const savedItems=[...snapshot.sheets,...snapshot.localSheets].map(s=>({id:s.sheet.id}));
    if(savedItems.length)setRecoveryNotice("Saving draft…");
    recoveryWrites.current=recoveryWrites.current.catch(()=>{}).then(async()=>{
      try{
        if(savedItems.length){const result=await saveOfflinePurchaseDraft(recoveryKey,{items:savedItems,sakshRecovery:snapshot});if(!result.saved)throw Error("Recovery not saved");}
        else await removeOfflinePurchaseDraft(recoveryKey);
        if(recoveryFingerprint.current===fingerprint)setRecoveryNotice(savedItems.length?(snapshot.sheets.length?"Purchase draft saved on this device.":"Draft saved on this device."):"");
      }catch{if(recoveryFingerprint.current===fingerprint){recoveryFingerprint.current=null;setRecoveryNotice("Purchase recovery could not be saved. Keep this tab open.");}}
    });
  },[recoveryReady,recoveryKey,recoveryWritable,threads,activeId]);
  const visibleRef=useRef(active);
  visibleRef.current=active;
  const thread=threads.find(t=>t.id===activeId)||threads[0];
  const ExtraComponent=Object.hasOwn(EXTRA_COMPONENTS,thread.view)?EXTRA_COMPONENTS[thread.view]:null;
  const [command,setCommand]=useState(null);
  const [sidebarOpen,setSidebarOpen]=useState(()=>!window.matchMedia("(max-width: 620px)").matches);
  const [conciergeFile,setConciergeFile]=useState(null);
  const [conciergeEnabled,setConciergeEnabled]=useState(()=>{try{return localStorage.getItem("saksh_concierge_auto_v1")!=="off";}catch{return true;}});
  function toggleConcierge(enabled){setConciergeEnabled(enabled);if(!enabled)setConciergeFile(null);try{localStorage.setItem("saksh_concierge_auto_v1",enabled?"on":"off");}catch{}}
  const [homeBackground,setHomeBackground]=useState(()=>{try{return readHomeBackground(window.localStorage);}catch{return "ink";}});
  function changeHomeBackground(value){setHomeBackground(value);try{saveHomeBackground(window.localStorage,value);}catch{}}
  const [menu,setMenu]=useState(null);
  const [menuSearch,setMenuSearch]=useState("");
  const [counterHasWork,setCounterHasWork]=useState(false);
  const logRef=useRef(null);
  const composerRef=useRef(null);
  const menuRef=useRef(null);
  const home=thread.view==="home";
  const emptyHome=home&&!thread.turns.length&&!thread.pending;
  const openWorkspace=view=>{navigateWorkspace(thread.id,view);setMenu(null);setMenuSearch("");};
  const reportCounterState=useRef(onCounterState);reportCounterState.current=onCounterState;
  const counterStateHandler=useRef(value=>{setCounterHasWork(value);reportCounterState.current?.(value);}).current;
  useEffect(()=>{if(thread.view==="expenses"&&!thread.expenseOpened)patch(thread.id,{expenseOpened:true});},[thread.id,thread.view,thread.expenseOpened]);
  useEffect(()=>{const el=logRef.current;if(el)el.scrollTop=el.scrollHeight;},[thread.id,thread.turns.length,thread.turns.at(-1)?.message,thread.pending]);
  useEffect(()=>{if(active&&home)composerRef.current?.focus({preventScroll:true});},[active,thread.id,home]);
  useEffect(()=>{
    if(!menu)return;
    const escape=e=>{if(e.key==="Escape"){setMenu(null);setMenuSearch("");}};
    const outside=e=>{if(menuRef.current&&!menuRef.current.contains(e.target)){setMenu(null);setMenuSearch("");}};
    document.addEventListener("keydown",escape);document.addEventListener("pointerdown",outside);
    return()=>{document.removeEventListener("keydown",escape);document.removeEventListener("pointerdown",outside);};
  },[menu]);
  const [language,setLanguage]=useState("en-IN");
  const [smartSpelling,setSmartSpelling]=useState(()=>{try{return localStorage.getItem("saksh-smart-spelling")!=="off";}catch{return true;}});
  const [packInstalling,setPackInstalling]=useState(false);
  const [packStatus,setPackStatus]=useState("");
  const [packRecovery,setPackRecovery]=useState(null);
  async function installLocalPack(){
    const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(typeof Speech?.install!=="function"||typeof Speech?.available!=="function"){setPackStatus("This browser does not support local pack installation. Try an updated Chrome or Edge.");return;}
    setPackInstalling(true);setPackStatus("Checking "+LANGS[language]+"…");
    try{const options={langs:[language],processLocally:true};const state=await Speech.available(options);if(state==="available"){setPackStatus("Language pack ready.");return;}if(state==="unavailable"){setPackStatus("Local recognition is unavailable for this language on this browser. Try English (US) or another supported language.");return;}setPackStatus("Downloading language pack…");const installed=await Speech.install(options);const ready=installed&&await Speech.available(options)==="available";setPackStatus(ready?"Language pack installed. Press Speak again.":installed?"Language pack download requested. Check again when the browser finishes.":"Language pack installation failed. Check browser support and permissions.");if(ready)setVoiceNotice("");}catch{setPackStatus("Could not install local language pack. Check browser permissions and try again.");}finally{setPackInstalling(false);}
  }
  const [listening,setListening]=useState(false);
  const [voiceMode,setVoiceMode]=useState("off");
  const [voiceSession,setVoiceSession]=useState(false);
  const [liveBilling,setLiveBilling]=useState(false);
  const [liveBills,setLiveBills]=useState({});
  const [livePreview,setLivePreview]=useState(null);
  const [voiceLatency,setVoiceLatency]=useState(null);
  // Warm the local index after each catalogue snapshot; no network round-trip.
  useEffect(()=>{prepareBillCatalogue(products);},[products]);
  const previewInputRef=useRef(null);
  previewInputRef.current=(id,partial)=>{
    const sessionState=liveSession.current;
    const threadState=threadsRef.current.find(t=>t.id===id);
    if(!sessionState||sessionState.id!==id||sessionState.awaitWake||sessionState.requireWake||!["home","billing"].includes(voiceWorkspaceView(sessionState,threadState))||loadingData||dataError)return null;
    const state=liveBillsRef.current[id]||emptyLiveBill();
    return previewLiveBill(state,counterBillInstruction(partial,state,products,billingAliases,voiceWorkspaceView(sessionState,threadState)==="billing"),products,billingAliases);
  };
  const [following,setFollowing]=useState(false);
  const [heard,setHeard]=useState([]);
  const [asks,setAsks]=useState([]);
  const [onlineHearing,setOnlineHearing]=useState(()=>{try{return localStorage.getItem("luna-online-hearing")==="on";}catch{return false;}});
  function changeOnlineHearing(on){
    if(on&&!window.confirm("Send speech from this microphone to an online service (Groq) to turn it into text? Only speech is sent, not silence, and Luna does not store recordings. Customers near the counter may be heard, so tell them the microphone is on."))return false;
    setOnlineHearing(on);try{localStorage.setItem("luna-online-hearing",on?"on":"off");}catch{}
    return true;
  }
  const [OnlineSpeech]=useState(()=>onlineRecognition(async(wav,lang,signal)=>{
    if(!countToday(window.localStorage,indiaDateKey()))throw Object.assign(Error("today's online listening limit is reached"),{fatal:true});
    const {data}=await supabase.auth.getSession();
    const r=await fetch(DEV+"/functions/v1/saksh-dev?"+new URLSearchParams({shop:profile.shop_id,lang}),{method:"POST",signal,headers:{"Content-Type":"audio/wav",Authorization:"Bearer "+data.session?.access_token},body:wav});
    const result=await r.json().catch(()=>null);
    if(!r.ok)throw Object.assign(Error(result?.error||"online hearing unavailable"),{fatal:r.status<500&&r.status!==429});
    return result;
  }));
  const liveBillsRef=useRef({});
  const liveSession=useRef(null);
  const liveSpeechBusy=useRef(false);
  const liveInputRef=useRef(null);
  liveInputRef.current=acceptLiveBillInput;
  const liveBill=liveBills[thread.id];
  const billingRows=useMemo(()=>(liveBill?.rows||[]).map(row=>{
    const matches=matchingLiveProducts(row.query,products,billingAliases);
    const matched=matches.length===1?matches[0]:null,suggestions=matches.length?[]:suggestBillProducts(row.query,products,billingAliases);
    const options=items=>items.map(p=>({p,key:catalogueBillKey(p,products)})).filter(x=>x.key).map(({p,key})=><option key={p.id} value={key}>{p.name}{p.sizeMl>1?" · "+p.sizeMl+" ml":""} · ₹{p.price}{p.barcode?" · "+p.barcode:""}</option>);
    return {row,matched,matches,suggestedOptions:matched?[]:options(suggestions),otherOptions:matched?[]:options(matches.length?matches:products.filter(p=>p.active&&p.name&&!suggestions.includes(p)))};
  }),[liveBill?.rows,products,billingAliases]);
  const billingSummary=liveBill?.rows.length?liveBillSummary(liveBill,products,billingAliases,getStock):null;
  function saveLiveBill(id,value,{alreadyRetired=false,trackEdit=false,keepUndo=false,speechReview=null}={}){
    const previous=liveBillsRef.current[id];
    // Retire a cancelled draft before its asynchronous encrypted deletion.
    if(!value.rows.length&&previous?.rows.length&&!alreadyRetired&&!retireDraft(window.sessionStorage,recoveryKey,previous.recoveryId)){
      setVoiceNotice("Cannot safely discard the saved bill. Check browser storage; the previous draft was kept.");
      return false;
    }
    const withHistory=trackEdit?recordLiveBillEdit(previous,value):{...value,undoHistory:keepUndo?value.undoHistory||[]:value.rows.length&&JSON.stringify(previous?.rows)===JSON.stringify(value.rows)?previous?.undoHistory||[]:[]};
    value={...withHistory,speechReview};
    const next=value.rows.length?{...value,recoveryId:previous?.rows.length?(previous.recoveryId||crypto.randomUUID()):crypto.randomUUID(),recovered:value.recovered??previous?.recovered??false}:{...value,recoveryId:undefined,recovered:false};
    liveBillsRef.current={...liveBillsRef.current,[id]:next};
    setLiveBills(liveBillsRef.current);
    patch(id,{billingRecovery:next.rows.length?{kind:"billing",id:next.recoveryId,status:"editing",revision:next.revision,rows:next.rows}:null});
    return true;
  }
  function applyBillingUndo(id,revision){
    if(!visibleRef.current||activeRef.current!==id||document.hidden||liveSpeechBusy.current||cartPending.current||requests.current.has(id))return false;
    const next=undoLiveBill(liveBillsRef.current[id],revision);
    if(!next){setVoiceNotice("No draft edit to undo.");return false;}
    return saveLiveBill(id,next,{keepUndo:true});
  }
  // Counter mode: apply clear orders, ask about doubtful ones, ignore the rest.
  function followConversation(id,raw,alternatives,sessionState){
    if(loadingData||dataError){setVoiceNotice("Catalogue not ready. Orders are not being added yet.");return;}
    let state=liveBillsRef.current[id]||emptyLiveBill();
    if(state.recovered||state.speechReview){setVoiceNotice("Finish checking the draft shown before new orders can be added.");return;}
    state=keepPreviousLiveBill(state,state.revision)||state;
    const score=alternatives[0]?.confidence,result=followCounter(raw,state,products,billingAliases,{last:sessionState.last,confidence:score>0?score:null});
    sessionState.last=result.last;
    const done=[];
    for(const {command,label} of result.commands){
      const next=applyCounterCommand(state,command,products,billingAliases);
      if(next.status!=="ready"||!saveLiveBill(id,next,{trackEdit:true}))continue;
      done.push(label);state=liveBillsRef.current[id];
    }
    const questions=result.asks.map(a=>({...a,id:crypto.randomUUID()}));
    setHeard(old=>[{id:crypto.randomUUID(),text:raw,done:done.join(", "),asked:questions.length>0},...old].slice(0,5));
    if(questions.length)setAsks(old=>[...old.filter(a=>!questions.some(q=>q.command===a.command)),...questions].slice(-4));
  }
  function answerAsk(id,ask,yes){
    setAsks(old=>old.filter(a=>a.id!==ask.id));
    if(!yes||!visibleRef.current||activeRef.current!==id||cartPending.current)return;
    const state=liveBillsRef.current[id]||emptyLiveBill();
    if(state.recovered||state.speechReview)return;
    const next=applyCounterCommand(keepPreviousLiveBill(state,state.revision)||state,ask.command,products,billingAliases);
    if(next.status==="clarify"){setVoiceNotice(next.notice);return;}
    saveLiveBill(id,next,{trackEdit:true});
  }
  function acceptLiveBillInput(id,text,{spoken=true,alternatives=[]}={}){
    const sessionState=liveSession.current;
    if(!visibleRef.current||activeRef.current!==id||document.hidden||sessionState?.id!==id||Date.now()>=sessionState.until)return false;
    const raw=String(text||"").trim();
    if(!raw)return false;
    if(spoken&&sessionState.counter&&!hasCounterWake(raw)){followConversation(id,raw,alternatives,sessionState);return true;}
    if(spoken&&(sessionState.awaitWake||sessionState.requireWake||hasCounterWake(raw))){
      const wake=extractWakePhrase(raw);
      if(!wake.detected||!hasCounterWake(raw))return true;
      sessionState.awaitWake=false;setVoiceMode("liveBilling");
      sessionState.until=renewLiveVoiceDeadline(sessionState,Date.now());
      if(!wake.command){setVoiceNotice(sessionState.requireWake?"Say Hey Luna followed by your full command.":"Listening. Say your command.");return true;}
      text=wake.command;
      alternatives=alternatives.map(a=>{const w=extractWakePhrase(a.transcript);return {...a,transcript:w.detected&&hasCounterWake(a.transcript)?w.command:""};});
    }else text=raw;
    if(captureWorkspaceNavigation(id,text,{spoken}))return true;
    if(isBillingWakeCommand(text)){sessionState.targetView="billing";sessionState.awaitWake=false;sessionState.purchaseTarget=false;sessionState.productTarget=false;sessionState.until=renewLiveVoiceDeadline(sessionState,Date.now());setVoiceMode("liveBilling");patch(id,{view:"billing",voiceDraft:null,draft:""});setVoiceNotice("Billing ready. Say product names and quantities; no AI call needed.");return true;}
    if(captureExtra(id,text,spoken)){sessionState.until=renewLiveVoiceDeadline(sessionState,Date.now());return true;}
    if(captureCountSheet(id,text,spoken)){sessionState.until=renewLiveVoiceDeadline(sessionState,Date.now());return true;}
    if(openExpenseFromText(id,text,spoken)){sessionState.until=renewLiveVoiceDeadline(sessionState,Date.now());return true;}
    if(captureExpenseFields(id,text)){sessionState.until=renewLiveVoiceDeadline(sessionState,Date.now());return true;}
    if(recallWorkspace(id,text)){sessionState.until=renewLiveVoiceDeadline(sessionState,Date.now());return true;}
    if(captureProducts(id,text)){sessionState.until=renewLiveVoiceDeadline(sessionState,Date.now());setVoiceNotice("Product draft updated locally. Continue speaking or edit the sheet.");return true;}
    if(capturePurchase(id,text)){sessionState.productTarget=false;sessionState.until=renewLiveVoiceDeadline(sessionState,Date.now());setVoiceNotice("Purchase draft updated locally. Continue speaking or edit the sheet.");return true;}
    const state=liveBillsRef.current[id]||emptyLiveBill();
    const view=voiceWorkspaceView(sessionState,threadsRef.current.find(t=>t.id===id));
    const hasDraft=(view==="billing"||view==="home")&&(state.rows.length>0||state.status==="clarify"||Boolean(state.undoHistory?.length));
    if(view==="billing"&&!loadingData&&!dataError)text=counterBillInstruction(text,state,products,billingAliases,true);
    if(view==="billing"&&state.speechReview&&!isLiveBillUndo(text)){sessionState.until=renewLiveVoiceDeadline(sessionState,Date.now());setVoiceNotice("Choose the uncertain instruction or keep the previous draft before continuing.");return true;}
    if(spoken&&(view==="billing"||(view==="home"&&isLiveBillInstruction(text,false)))&&!loadingData&&!dataError&&alternatives.length){
      const review=reviewLiveBillSpeech(state,alternatives,products,billingAliases,view==="billing");
      if(review){sessionState.until=renewLiveVoiceDeadline(sessionState,Date.now());retargetVoice(sessionState,"billing");saveLiveBill(id,{...state,revision:state.revision+1,status:"clarify",notice:review.notice},{keepUndo:true,speechReview:review});patch(id,{view:"billing"});setVoiceNotice(review.notice);return true;}
    }
    // Never turn exact acknowledgements or generic price chatter into a draft
    // correction. Competing speech alternatives are reviewed above first.
    if(spoken&&view==="billing"&&state.rows.length&&!state.speechReview&&!hasCounterWake(raw)&&isCounterSmallTalk(text)){
      setVoiceNotice("Conversation ignored. Billing draft unchanged.");return true;
    }
    if(view==="billing"&&isLiveBillUndo(text)){sessionState.until=renewLiveVoiceDeadline(sessionState,Date.now());applyBillingUndo(id,state.revision);return true;}
    if(spoken&&editableWorkspaceView(view)){flagIncompleteWorkspace(sessionState,"Unclear field instruction. Repeat or verify this draft.");return true;}
    if(!spoken&&!isLiveBillInstruction(text,hasDraft)&&!(requests.current.has(id)&&pendingVoiceCorrection(text,pendingBillSource.current.get(id)?.text,products,billingAliases)))return false;
    sessionState.until=renewLiveVoiceDeadline(sessionState,Date.now());
    if(!hasDraft&&requests.current.has(id)){
      const correction=pendingVoiceCorrection(text,pendingBillSource.current.get(id)?.text,products,billingAliases);
      if(correction){
        cancelPendingRequest(id);
        if(correction.kind==="bill"){
          retargetVoice(sessionState,"billing");saveLiveBill(id,{...correction.state,revision:state.revision+1});patch(id,{view:"billing",voiceDraft:null});
          setVoiceNotice("Previous request stopped. Latest billing draft ready.");
        }else if(correction.kind==="review"){
          patch(id,{voiceDraft:correction.text});setVoiceNotice("Previous request stopped. Review the corrected instruction before sending.");
        }else{
          patch(id,{voiceDraft:null});setVoiceNotice(correction.kind==="cancel"?"Previous request cancelled.":"Previous request stopped. Repeat the full corrected instruction.");
        }
        return true;
      }
    }
    if(isLiveBillInstruction(text,hasDraft)){
      if(!hasDraft&&requests.current.has(id))cancelPendingRequest(id);
      const next=reviseLiveBill(state,text,products,billingAliases);
      if(!saveLiveBill(id,next,{trackEdit:!isLiveBillCancel(text)}))return true;
      if(next.rows.length){sessionState.targetView="billing";patch(id,{view:"billing"});}
      setVoiceNotice(next.notice);
      return true;
    }
    if(spoken&&hasDraft){
      saveLiveBill(id,{...state,revision:state.revision+1,status:"clarify",notice:"Unclear correction. Repeat the billing instruction before adding to cart."});
      setVoiceNotice("Unclear correction. Repeat or discard the draft.");
      return true;
    }
    if(spoken){
      // Non-billing requests retain the normal review/command pathway.
      // Do not overwrite an unreviewed transcript or trigger an AI request from ambient speech.
      patch(id,t=>({voiceDraft:[t.voiceDraft,text].filter(Boolean).join(" ").slice(0,500)}));
      setVoiceNotice("Voice captured. Send the transcript when ready; microphone remains active.");
      return true;
    }
    return false;
  }
  const [bargeEnabled,setBargeEnabled]=useState(false);
  const [bareStop,setBareStop]=useState(false);
  const [enhancedMic,setEnhancedMic]=useState(false);
  const [micDevice,setMicDevice]=useState("");
  const [micDevices,setMicDevices]=useState([]);
  const [micHealth,setMicHealth]=useState(null);
  const [micLevel,setMicLevel]=useState(null);
  const [micNotice,setMicNotice]=useState("");
  const [speechHints,setSpeechHints]=useState(null);
  const [requireCounterWake,setRequireCounterWake]=useState(false);
  const diagnosticsVisible=useRef(false);diagnosticsVisible.current=menu==="settings";
  const hintsRef=useRef([]);
  const speechHintList=useMemo(()=>catalogueSpeechHints(products,billingAliases),[products,billingAliases]);
  hintsRef.current=speechHintList;
  const speechCatalogueRef=useRef(null);speechCatalogueRef.current={products,aliases:billingAliases,ready:!loadingData&&!dataError};
  const fragmentTimer=useRef(null);
  const micStartWatchdog=useRef(null);
  function clearMicStartWatchdog(){micStartWatchdog.current?.();micStartWatchdog.current=null;}
  const deviceRequest=useRef(0);
  async function refreshMicrophones(){
    const request=++deviceRequest.current;
    try{
      if(!navigator.mediaDevices?.enumerateDevices)throw Error("Unavailable");
      const found=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==="audioinput");
      if(request!==deviceRequest.current)return;
      setMicDevices(found);setMicNotice(found.length?"Devices listed. Labels may require microphone permission.":"No microphone listed by the browser.");
    }catch{if(request===deviceRequest.current)setMicNotice("Microphone list unavailable in this browser.");}
  }
  const [autoReplyLanguage,setAutoReplyLanguage]=useState(true);
  const audioStreams=useRef(new WeakMap());
  const audioPreparing=useRef(new WeakSet());
  const audioPreferences=useRef({enhancedMic,autoReplyLanguage,micDevice,requireCounterWake});
  audioPreferences.current={enhancedMic,autoReplyLanguage,micDevice,requireCounterWake};
  const [bargeStatus,setBargeStatus]=useState("");
  const [handsFreeHelp,setHandsFreeHelp]=useState(false);
  const bargeRecognition=useRef(null);
  const wakeRequired=useRef(true);
  const voicePreferences=useRef({handsFreeHelp});
  voicePreferences.current={handsFreeHelp};
  const voiceSessionUntil=useRef(0);
  const [visionOpen,setVisionOpen]=useState(false);
  const [interim,setInterim]=useState("");
  const [voiceNotice,setVoiceNotice]=useState("");
  const voiceEpoch=useRef(0);
  const voiceTimer=useRef(null);
  const voiceCommitTimer=useRef(null);
  const submitRef=useRef(null);
  submitRef.current=submit;
  const [speechEnabled,setSpeechEnabled]=useState(false);
  const [connection,setConnection]=useState("Checking backend…");
  const quotaKey=quotaCacheKey(session?.user?.id,profile?.shop_id);
  const [groqQuota,setGroqQuota]=useState(()=>{try{return loadQuota(window.sessionStorage,quotaKey);}catch{return null;}});
  useEffect(()=>{if(groqQuota){try{saveQuota(window.sessionStorage,quotaKey,groqQuota);}catch{}}},[groqQuota,quotaKey]);
  function observeQuota(data){if(data?.groq_usage)setGroqQuota(old=>mergeGroqUsage(old,data.groq_usage));}
  const recognition=useRef(null);
  const requests=useRef(new Map());
  const pendingBillSource=useRef(new Map());
  const streams=useRef(new Map());
  const cartPending=useRef(null);
  const lastScanId=useRef(lastScan?.id);
  const voiceSettings=useRef({language,speechEnabled});
  voiceSettings.current={language,speechEnabled};
  const supported=Boolean(window.SpeechRecognition||window.webkitSpeechRecognition);
  const patch=(id,value)=>setThreads(old=>patchThread(old,id,value));
  function navigateWorkspace(id,view,{spoken=false}={}){
    if(activeRef.current!==id||!recoveryReady)return false;
    const current=threadsRef.current.find(t=>t.id===id),session=liveSession.current;
    const keepVoice=Boolean(spoken&&session?.id===id&&recognition.current&&!session.awaitWake&&continuousVoiceViews.has(view)&&!(view==="purchaseSheet"&&current?.receivingPayload));
    if(keepVoice){clearBillingFragment(session);retargetVoice(session,view);session.until=renewLiveVoiceDeadline(session,Date.now());setLivePreview(null);setInterim("");}
    else stopVoice();
    cancelPendingRequest(id);cancelVoiceReply(id);
    if(Object.hasOwn(extraKinds,view))openExtraSheet(id,view,keepVoice);
    else if(view==="countSheet")openCountSheet(id,keepVoice);
    else if(view==="productSheet")openProducts(id);
    else if(view==="purchaseSheet"||view==="receive stock")openPurchase(id);
    else if(view==="inventory")openInventory(id,false);
    else patch(id,{view,lowOnly:false,stockFilter:"",voiceDraft:null});
    setVoiceNotice(keepVoice?"Workspace switched. Listening locally in the selected draft.":"Workspace switched. Previous drafts retained. Press Speak to resume local listening.");
    return true;
  }
  function captureWorkspaceNavigation(id,raw,{spoken=false}={}){
    const risk=riskCountRequest(raw);
    if(risk){
      if(navigateWorkspace(id,"risk count",{spoken})){
        patch(id,{riskCountRequest:{id:crypto.randomUUID(),limit:risk.limit},draft:""});
        append(id,"You",String(raw).slice(0,500));
        say(id,"Opening the existing risk-based stock count. Review the recommended products before starting a count. No inventory changed.");
      }
      return true;
    }
    let view=workspaceNavigation(raw);
    const t=threadsRef.current.find(t=>t.id===id);
    if(!view&&!spoken&&editableWorkspaceView(t?.view)){
      const text=localNaturalCommand(raw,{spelling:smartSpelling})||String(raw||"").trim().toLowerCase();
      const m=text.match(/^(?:show|open) (dashboard|inventory)$/i);
      if(m)view=m[1].toLowerCase();
    }
    if(!view)return false;
    if(navigateWorkspace(id,view,{spoken})){append(id,"You",String(raw).slice(0,500));say(id,"Opening "+(WORKSPACES[view]||"chat")+". Your other drafts are retained.");}
    return true;
  }
  function sendWorkspace(id,kind,draftId,revision){
    if(!visibleRef.current||activeRef.current!==id||document.hidden||liveSpeechBusy.current)return;
    const liveDraft=kind==="billing"?liveBillsRef.current[id]:null;
    const userTurnId=crypto.randomUUID(),replyTurnId=crypto.randomUUID();
    setThreads(old=>submitWorkspaceInput(old,{threadId:id,kind,draftId,revision,userTurnId,replyTurnId,catalogue:{products,categories:categories||[],suppliers:suppliers||[],today:indiaDateKey()},liveDraft}));
  }
  function openExtraSheet(id,view,keepVoice=false){if(!recoveryReady){say(id,"Checking saved drafts. Repeat when ready.");return;}if(keepVoice)retargetVoice(liveSession.current,view);else stopVoice();const d=newExtraSheet(extraKinds[view],crypto.randomUUID(),crypto.randomUUID(),indiaDateKey());patch(id,t=>({view,[view]:t[view]||d,draft:""}));}
  function captureExtra(id,raw,keepVoice=false){const view=extraStart(raw);if(view){openExtraSheet(id,view,keepVoice);append(id,"You",String(raw));say(id,"Editable draft ready. Send the sheet for validation before reviewing the operation.");return true;}const t=threadsRef.current.find(t=>t.id===id),target=voiceWorkspaceView(liveSession.current,t);if(!Object.hasOwn(extraKinds,target)||isCountStart(raw)||isExpenseStart(raw)||isProductStart(raw)||isPurchaseStart(raw)||isWorkspaceRecall(raw)||/^(?:show|open)\s+/i.test(String(raw).trim()))return false;patch(id,x=>x[target]?.status==="editing"?{[target]:extraText(x[target],raw,products,suppliers||[])}:{});return true;}
  function reviewExtra(id,view,d){if(activeRef.current!==id||liveSpeechBusy.current||extraIssues(d,{products,suppliers:suppliers||[],today:indiaDateKey()}).length)return;stopVoice();if(view==="payrollSheet"){const data=payrollData(d.rows[0],indiaDateKey());if(data)patch(id,{view:"payroll",financeImport:{id:d.id+":"+d.revision,data}});}else patch(id,{view:"purchase orders",orderImport:{id:d.id+":"+d.revision,header:{...d.header},rows:d.rows.map(r=>({...r}))}});}
  function openCountSheet(id,keepVoice=false){
    if(!recoveryReady){say(id,"Checking saved drafts. Repeat when ready.");return;}
    if(keepVoice)retargetVoice(liveSession.current,"countSheet");else stopVoice();const draft=newCountWorkspace(crypto.randomUUID());patch(id,t=>({view:"countSheet",countSheet:t.countSheet||draft,draft:""}));
  }
  function changeCountSheet(id,fn){patch(id,t=>t.countSheet?.status==="editing"?{countSheet:fn(t.countSheet)}:{});}
  function captureCountSheet(id,raw,keepVoice=false){
    if(isCountStart(raw)){openCountSheet(id,keepVoice);append(id,"You",String(raw));say(id,"Physical count draft ready. Choose products and enter actual quantities. Sending this sheet will not change inventory.");return true;}
    const t=threadsRef.current.find(t=>t.id===id);
    if(voiceWorkspaceView(liveSession.current,t)!=="countSheet"||!isCountFieldText(raw))return false;
    const rowId=crypto.randomUUID();changeCountSheet(id,d=>applyCountText(d,raw,products,rowId));return true;
  }
  function queueExpenseField(id,raw){const commandId=crypto.randomUUID();patch(id,t=>({expenseCommands:enqueueExpenseCommand(t.expenseCommands,commandId,raw)}));}
  function captureExpenseFields(id,raw){const t=threadsRef.current.find(t=>t.id===id);if(voiceWorkspaceView(liveSession.current,t)!=="expenses"||!isExpenseFieldText(raw))return false;queueExpenseField(id,raw);return true;}
  function sendExpense(id,expenseDraft,expenseCategories){
    if(!visibleRef.current||activeRef.current!==id||document.hidden||liveSpeechBusy.current||threadsRef.current.find(t=>t.id===id)?.expenseCommands?.length)return;
    const userTurnId=crypto.randomUUID(),replyTurnId=crypto.randomUUID();
    setThreads(old=>submitWorkspaceInput(old,{threadId:id,kind:"expense",draftId:expenseDraft.id,revision:expenseDraft.revision,userTurnId,replyTurnId,catalogue:{expenseCategories,today:indiaDateKey()},expenseDraft}));
  }
  function openExpenseFromText(id,raw,keepVoice=false){
    if(!isExpenseStart(raw))return false;
    if(!recoveryReady){say(id,"Checking saved drafts. Repeat when ready.");return true;}
    if(keepVoice)retargetVoice(liveSession.current,"expenses");else stopVoice();patch(id,{view:"expenses",expenseOpened:true,draft:""});
    append(id,"You",String(raw));say(id,"Expense form ready. Enter or edit the details, then Send to Luna for validation. Recording requires a separate confirmation.");return true;
  }
  function recallWorkspace(id,raw){
    if(!isWorkspaceRecall(raw))return false;
    append(id,"You",String(raw));append(id,"Saksh",lastWorkspaceReceipt(threadsRef.current.find(t=>t.id===id)),{kind:"workspaceReceipt"});return true;
  }
  function openProducts(id,reset=false){if(!recoveryReady){say(id,"Checking saved drafts. Repeat when ready.");return;}const draft=newProductWorkspace(crypto.randomUUID(),crypto.randomUUID());if(liveSession.current?.id===id){liveSession.current.targetView="productSheet";liveSession.current.productTarget=true;liveSession.current.purchaseTarget=false;}patch(id,t=>({view:"productSheet",productSheet:reset||!t.productSheet?draft:t.productSheet}));}
  function changeProducts(id,fn,action){patch(id,t=>{const d=t.productSheet;if(!d||d.status!=="editing")return {};if(action==="undo")return {productSheet:undoWorkspace(d)};if(action==="acknowledge")return {productSheet:acknowledgeProductInstruction(d)};if(action==="select")return {productSheet:{...d,selected:fn}};return {productSheet:updateProductRows(d,fn)};});}
  function flagProductSpeech(id,message){patch(id,t=>t.productSheet?.status==="editing"?{productSheet:flagProductInstruction(t.productSheet,message)}:{});}
  function captureProducts(id,raw){const t=threadsRef.current.find(t=>t.id===id),live=liveSession.current?.id===id?liveSession.current:null;if(isProductStart(raw)){openProducts(id);append(id,"You",String(raw).slice(0,500));say(id,"Product entry sheet ready. Tell me the name, size, barcode, category and prices. You can continue speaking or edit the cells. Stock is received separately.");return true;}if(isPurchaseStart(raw)){if(live)live.productTarget=false;return false;}if(voiceWorkspaceView(live,t)!=="productSheet")return false;if(t?.productSheet&&t.productSheet.status!=="editing"){say(id,"This product draft is no longer editable. Check Product Master and start a new draft.");return true;}const ids=Array.from({length:201},()=>crypto.randomUUID());patch(id,current=>{let i=0;return current.productSheet?.status==="editing"?{productSheet:applyProductText(current.productSheet,raw,categories||[],()=>ids[i++])}:{};});return true;}
  function openPurchase(id){if(liveSession.current?.id===id){liveSession.current.targetView=threadsRef.current.find(t=>t.id===id)?.receivingPayload?"purchaseReview":"purchaseSheet";liveSession.current.productTarget=false;liveSession.current.purchaseTarget=liveSession.current.targetView==="purchaseSheet";}if(!recoveryReady){setRecoveryNotice("Checking saved purchase drafts. Try again when ready.");return;}const draftId=crypto.randomUUID();patch(id,t=>({view:t.receivingPayload?"purchaseReview":"purchaseSheet",purchaseSheet:!t.purchaseSheet||t.purchaseSheet.status==="complete"?newWorkspace("receiveStock",draftId):t.purchaseSheet}));}
  function changePurchase(id,fn){patch(id,t=>t.purchaseSheet?.status==="editing"?{purchaseSheet:fn(t.purchaseSheet)}:{});}
  function capturePurchase(id,raw){if(!recoveryReady&&isPurchaseStart(raw)){say(id,"Checking saved purchase drafts. Please repeat the purchase request when recovery is ready.");return true;}const t=threadsRef.current.find(t=>t.id===id);const live=liveSession.current?.id===id?liveSession.current:null;if(isPurchaseStart(raw)){if(live)live.purchaseTarget=true;openPurchase(id);append(id,"You",String(raw).slice(0,500));say(id,t?.receivingPayload?"Your existing purchase review is open.":"Purchase sheet ready. Tell me the supplier, invoice number, date and products. You can keep speaking or edit any cell.");return true;}if(voiceWorkspaceView(live,t)==="purchaseReview"&&t?.receivingPayload){if(!/^(?:show|open)\s+/i.test(String(raw)))say(id,"Your purchase is in final review. Edit the receiving form directly or open another conversation.");else return false;return true;}if(voiceWorkspaceView(live,t)!=="purchaseSheet")return false;const ids=Array.from({length:201},()=>crypto.randomUUID());changePurchase(id,d=>{let i=0;return applyPurchaseText(d,raw,products,()=>ids[i++]);});return true;}
  function discardPurchase(id){
    const draft=threadsRef.current.find(t=>t.id===id)?.purchaseSheet;
    if(draft?.status!=="editing"||reviewPreparing.current.has(id))return;
    if(!window.confirm("Discard this unfinished purchase sheet? No stock has been received."))return;
    if(!retireDraft(window.sessionStorage,recoveryKey,draft.id)){say(id,"Cannot safely discard the saved purchase. Check browser storage; the previous draft was kept.");return;}
    stopVoice();
    patch(id,t=>t.purchaseSheet?.id===draft.id&&t.purchaseSheet.status==="editing"?{purchaseSheet:null,view:"home"}:{});
  }
  async function reviewPurchase(id,payload,revision){
    if(activeRef.current!==id||liveSpeechBusy.current||loadingData||dataError||reviewPreparing.current.has(id))return;
    const current=threadsRef.current.find(t=>t.id===id)?.purchaseSheet;
    if(!current||current.revision!==revision||current.status!=="editing")return;
    reviewPreparing.current.add(id);stopVoice();
    try{
      const key=reviewRecoveryKey(recoveryKey,current.id);
      if(key&&recoveryWritable){try{const saved=await saveOfflinePurchaseDraft(key,payload);if(!saved.saved)throw Error("No saved review");}catch{setRecoveryWritable(false);setRecoveryNotice("Could not save receiving review locally. Keep this tab open.");}}
      patch(id,t=>t.purchaseSheet?.id===current.id&&t.purchaseSheet.revision===revision&&t.purchaseSheet.status==="editing"?{purchaseSheet:{...t.purchaseSheet,status:"review"},receivingPayload:payload,receivingRestored:false,view:"purchaseReview"}:{});
    }finally{reviewPreparing.current.delete(id);}
  }
  function purchaseFinished(id,receipt){patch(id,t=>({purchaseSheet:t.purchaseSheet?{...t.purchaseSheet,status:"complete"}:null,receivingPayload:null,view:"home"}));say(id,"Purchase received. Receipt ID: "+receipt);}
  const append=(id,role,message,extra={})=>setThreads(old=>appendTurn(old,id,{id:crypto.randomUUID(),role,message,...extra}));
  function say(id,message){
    append(id,"Saksh",message);
    speak(id,message);
  }
  function speak(id,message,onStart=null){
    const config=voiceSettings.current;
    if(!liveSession.current&&visibleRef.current&&activeRef.current===id&&config.speechEnabled&&window.speechSynthesis&&!recognition.current){
      const utterance=new SpeechSynthesisUtterance(message);
      utterance.lang=audioPreferences.current.autoReplyLanguage?detectVoiceLanguage(message,config.language):config.language;
      const localOnly=voiceSessionUntil.current>Date.now(),voice=pickReplyVoice(window.speechSynthesis.getVoices(),utterance.lang,localOnly);
      if(voice)utterance.voice=voice;
      else if(localOnly){setVoiceNotice("No installed local speech voice for this language. Text remains available.");return;}
      if(onStart)utterance.onstart=onStart;
      utterance.onerror=e=>{if(visibleRef.current&&activeRef.current===id&&!["canceled","interrupted"].includes(e.error))setVoiceNotice("Speech playback unavailable: "+e.error);};
      window.speechSynthesis.speak(utterance);
    }
  }
  function interruptSpeech(id=activeRef.current){
    const stream=streams.current.get(id);if(stream)stream.muted=true;
    window.speechSynthesis?.cancel();
  }
  function releaseLiveCapture(sessionState){
    const capture=sessionState?.capture;
    if(!capture)return;
    sessionState.capture=null;
    capture.cleanup?.();
    releaseAudioStream(capture.stream);
  }
  function clearBillingFragment(sessionState){
    clearTimeout(fragmentTimer.current);fragmentTimer.current=null;
    if(sessionState)sessionState.fragment=null;
  }
  function watchLiveCapture(sessionState,capture){
    const activeCapture=()=>liveSession.current===sessionState&&sessionState.capture===capture;
    const update=health=>{
      if(!activeCapture())return;
      setMicHealth(health);
      if(health.state==="disconnected"||health.state==="muted"){
        stopVoice();setMicHealth(health);
        setVoiceNotice("Microphone "+health.state+". Your draft is retained. Check the device, then press Speak.");
      }
    };
    const unobserve=observeMicrophone(capture.track,update);
    let context=null,source=null,analyser=null,timer=null;
    // Measure RMS locally only while diagnostics is open. No recording or upload.
    try{
      const Audio=window.AudioContext||window.webkitAudioContext;
      if(Audio){
        context=new Audio();source=context.createMediaStreamSource(capture.stream);
        analyser=context.createAnalyser();analyser.fftSize=256;source.connect(analyser);
        const samples=new Float32Array(analyser.fftSize);
        void context.resume?.().catch(()=>{});
        timer=setInterval(()=>{if(activeCapture()&&diagnosticsVisible.current&&context.state==="running"){analyser.getFloatTimeDomainData(samples);setMicLevel(microphoneLevel(samples));}},250);
      }
    }catch{try{source?.disconnect();}catch{}try{void context?.close()?.catch(()=>{});}catch{}context=null;source=null;analyser=null;}
    capture.cleanup=()=>{unobserve();clearInterval(timer);try{source?.disconnect();}catch{}try{void context?.close()?.catch(()=>{});}catch{}};
    update(microphoneHealth(capture.track));
  }
  async function startLiveMicrophone(r,sessionState,valid){
    try{
      if(!sessionState.enhancedMic){if(valid()){setMicHealth(microphoneHealth(null));r.start();}return;}
      if(!reusableMicrophone(sessionState.capture,sessionState.deviceId)){
        releaseLiveCapture(sessionState);
        const capture=await prepareRecognitionAudio(navigator.mediaDevices,valid,sessionState.deviceId);
        if(!capture)return;
        if(!valid()){releaseAudioStream(capture.stream);return;}
        sessionState.capture={...capture,deviceId:sessionState.deviceId};
        watchLiveCapture(sessionState,sessionState.capture);
      }
      if(valid()&&reusableMicrophone(sessionState.capture,sessionState.deviceId))r.start(sessionState.capture.track);
    }catch(e){
      if(valid()){stopVoice();setVoiceNotice("Could not start the selected local microphone. Check permissions or disable enhanced microphone input.");}
    }
  }
  function releaseRecognitionAudio(r){
    if(!r)return;
    releaseAudioStream(audioStreams.current.get(r));audioStreams.current.delete(r);
  }
  async function startRecognitionAudio(r,valid,onError){
    audioPreparing.current.add(r);
    try{
      if(audioPreferences.current.enhancedMic){
        const capture=await prepareRecognitionAudio(navigator.mediaDevices,valid);
        if(!capture)return;
        audioStreams.current.set(r,capture.stream);
        if(!valid()){releaseRecognitionAudio(r);return;}
        // Experimental track input; no silent fallback to cloud or a second mic.
        r.start(capture.track);
      }else if(valid())r.start();
    }catch(e){releaseRecognitionAudio(r);if(valid())onError(e);}
    finally{audioPreparing.current.delete(r);}
  }
  function stopBarge(){
    const r=bargeRecognition.current;bargeRecognition.current=null;
    try{r?.abort();}catch{}releaseRecognitionAudio(r);
  }
  function cancelPendingRequest(id){
    const controller=requests.current.get(id);
    if(!controller)return false;
    controller.abort();requests.current.delete(id);pendingBillSource.current.delete(id);
    interruptSpeech(id);patch(id,{pending:false});return true;
  }
  function cancelVoiceReply(id=activeRef.current){
    interruptSpeech(id);streams.current.get(id)?.controller.abort();
  }
  function select(id){if(id!==activeRef.current){stopVoice();setAsks([]);setVisionOpen(false);setMenu(null);}activeRef.current=id;setActiveId(id);window.speechSynthesis?.cancel();}
  function newConversation(withContext=false){
    if(threads.length>=MAX_THREADS)return;
    const origin=threadsRef.current.find(t=>t.id===activeRef.current);
    const next=makeThread(crypto.randomUUID());
    if(withContext===true&&origin){next.context=cleanContext(origin.context);next.reportTopic=safeReportTopic(origin.reportTopic);}
    setThreads(old=>old.length<MAX_THREADS?[...old,next]:old);
    select(next.id);
  }
  useEffect(()=>{
    const controller=new AbortController();
    fetch(DEV+"/functions/v1/saksh-dev",{signal:controller.signal}).then(r=>r.ok?r.json():Promise.reject()).then(data=>{
      setConnection(data.configured?"AI configured: "+(data.providers||[]).map(p=>p.name+(p.synthetic_only?" (test only)":"")).join(" → "):"Groq secret missing");
    }).catch(()=>{if(!controller.signal.aborted)setConnection("Backend status unavailable");});
    return()=>controller.abort();
  },[]);
  useEffect(()=>{
    if(!lastScan?.id||lastScanId.current===lastScan.id)return;
    lastScanId.current=lastScan.id;
    if(!visibleRef.current)return;
    if(thread.view==="countSheet"){const rowId=crypto.randomUUID();changeCountSheet(thread.id,d=>scanCountDraft(d,lastScan.barcode,products,rowId));}
    else if(thread.view==="purchaseSheet"){const p=matchProduct(lastScan.barcode,products);const rowId=crypto.randomUUID();changePurchase(thread.id,d=>p?addRows(d,[selectProduct(newPurchaseRow(rowId),p)]):{...d,notice:"Barcode not uniquely matched. Select the product manually."});
    }else if(thread.view==="inventory"){
      showStock(activeRef.current,lastScan.barcode);
    }else if(["home","billing","dashboard"].includes(thread.view)){
      patch(activeRef.current,{view:"billing"});
    }
  },[lastScan?.id]);
  useEffect(()=>{
    // Browsers load the voice list on first request.
    window.speechSynthesis?.getVoices();
    function onVisibility(){if(!document.hidden)return;const counter=liveSession.current?.counter;stopVoice();if(counter)setVoiceNotice("Following stopped because Luna was hidden. Press Follow conversation to continue.");}
    document.addEventListener("visibilitychange",onVisibility);
    return()=>{document.removeEventListener("visibilitychange",onVisibility);voiceEpoch.current++;deviceRequest.current++;clearMicStartWatchdog();clearTimeout(voiceTimer.current);clearTimeout(voiceCommitTimer.current);clearBillingFragment(liveSession.current);releaseLiveCapture(liveSession.current);liveSession.current=null;stopBarge();recognition.current?.abort();releaseRecognitionAudio(recognition.current);recognition.current=null;window.speechSynthesis?.cancel();for(const controller of requests.current.values())controller.abort();requests.current.clear();};
  },[]);
  useEffect(()=>{
    if(!active){
      setMenu(null);stopVoice();setVisionOpen(false);window.speechSynthesis?.cancel();
      if(cartPending.current&&command?.draftId){
        patch(command.threadId,t=>({turns:t.turns.map(x=>x.id===command.draftId?{...x,draftStatus:"needs_review"}:x)}));
      }
      cartPending.current=null;setCommand(null);
    }
  },[active]);
  async function aiDraft(id,text){
    if(requests.current.has(id)||!session?.access_token||!profile?.shop_id){say(id,"An AI request is already running or sign-in is required.");return;}
    if(requests.current.size>=2){say(id,"Two AI requests are active. Local billing remains available.");return;}
    const controller=new AbortController();requests.current.set(id,controller);pendingBillSource.current.set(id,{controller,text});patch(id,{pending:true});
    try{
      const r=await fetch(DEV+"/functions/v1/saksh-dev",{method:"POST",signal:controller.signal,headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token},body:JSON.stringify({mode:"draft",message:text.slice(0,2000),selected_shop_id:profile.shop_id,scope:"SHOP",...aiContext(id,"draft")})});
      const data=await r.json();observeQuota(data);if(!r.ok)throw Error(data.error||"AI draft unavailable");
      if(controller.signal.aborted)return;
      if(data.kind==="clarify"){rememberExchange(id,"draft",text,data.question);say(id,data.question);return;}
      const rows=data.kind==="draft"&&Array.isArray(data.rows)?parseBillDraft(formatBillDraft(data.rows)):null;
      if(!rows)throw Error("Invalid AI draft");
      rememberExchange(id,"draft",text,formatBillDraft(rows));
      draftReply(id,rows);
    }catch(e){if(!controller.signal.aborted)say(id,"AI draft failed: "+e.message+". You can use prepare bill: 2 x exact product name.");}
    finally{if(pendingBillSource.current.get(id)?.controller===controller)pendingBillSource.current.delete(id);if(requests.current.get(id)===controller){requests.current.delete(id);if(!controller.signal.aborted)patch(id,{pending:false});}}
  }
  function draftReply(id,rows){
    rows=rows.map(row=>{const found=matchingLiveProducts(row.query,products,billingAliases),key=found.length===1?catalogueBillKey(found[0],products):null;return key?{...row,query:key}:row;});
    append(id,"Saksh",formatBillDraft(rows),{kind:"billDraft",rows,draftStatus:"ready"});
    speak(id,"Billing draft ready. Review the products and quantities before applying.");
  }
  function showStock(id,query){
    const p=findStockProduct(products,query);
    patch(id,{view:"inventory",stockFilter:String(query||"")});
    if(loadingData||dataError||!p||!Object.hasOwn(inventory,p.id)){
      say(id,"Stock not verified. Choose a unique active catalogue product and check the inventory panel.");return;
    }
    say(id,p.name+" — "+getStock(p.id)+" units in the current shop snapshot."+(stockSyncStatus!=="LIVE"?" Live sync is not confirmed.":""));
  }
  function openInventory(id,lowOnly=false){
    patch(id,{view:"inventory",stockFilter:"",lowOnly});
    if(loadingData||dataError){say(id,"Opening inventory. The current stock snapshot is loading or unavailable; no quantities have been guessed.");return;}
    const summary=summarizeInventory(products,inventory,getStock,{lowOnly});
    const number=new Intl.NumberFormat("en-IN");
    const lines=[lowOnly?"Low stock: "+number.format(summary.rows.length)+" products at or below minimum.":"Your inventory: "+number.format(summary.active)+" active products.",number.format(summary.units)+" units across "+number.format(summary.rows.length)+" products with known stock."];
    if(summary.unknown)lines.push(number.format(summary.unknown)+" active products have unverified quantities.");
    if(stockSyncStatus!=="LIVE")lines.push("These are the current loaded shop quantities; live sync is not confirmed.");
    lines.push("The inventory panel below shows product names, barcodes and quantities. Use the filter to view any item.");
    say(id,lines.join("\n"));
  }
  function showStock(id,query){
    const p=findStockProduct(products,query);
    patch(id,{view:"inventory",stockFilter:String(query||"")});
    if(loadingData||dataError||!p||!Object.hasOwn(inventory,p.id)){
      say(id,"Stock not verified. Choose a unique active catalogue product and check the inventory panel.");return;
    }
    say(id,p.name+" — "+getStock(p.id)+" units in the current shop snapshot."+(stockSyncStatus!=="LIVE"?" Live sync is not confirmed.":""));
  }
  function lossDraft(id,intent){
    if(loadingData||dataError||stockSyncStatus!=="LIVE"){say(id,"Live inventory is required before preparing a loss adjustment.");return;}
    const result=validateLoss(intent,products,getStock);
    if(!result.ok||!Object.hasOwn(inventory,result.product?.id)){say(id,result.error||"Stock is not verified.");return;}
    append(id,"Saksh",({BROKEN:"broken",DAMAGE:"damaged",MISSING:"missing"})[intent.kind]+": "+intent.quantity+" x "+result.product.name,{kind:"lossDraft",loss:{kind:intent.kind,quantity:intent.quantity,query:result.product.name},draftStatus:"ready"});
    patch(id,{view:"inventory"});
  }
  async function applyLoss(id,turn){
    if(!visibleRef.current||lossPending.current||turn.draftStatus!=="ready"||loadingData||dataError||stockSyncStatus!=="LIVE"||!navigator.onLine)return;
    const checked=validateLoss(turn.loss,products,getStock);
    if(!checked.ok||!Object.hasOwn(inventory,checked.product?.id)){say(id,checked.error||"Stock is not verified.");return;}
    if(!window.confirm("Record "+turn.loss.kind.toLowerCase()+" of "+checked.quantity+" × "+checked.product.name+" in this shop? This reduces stock."))return;
    lossPending.current=turn.id;
    const mark=status=>patch(id,t=>({turns:t.turns.map(x=>x.id===turn.id?{...x,draftStatus:status}:x)}));
    mark("applying");
    try{
      const result=await adjustStock({productId:checked.product.id,adjustmentType:turn.loss.kind,quantityChange:-checked.quantity,reason:"Owner confirmed SAKSH "+turn.loss.kind.toLowerCase()+" adjustment"});
      mark(result.ok?"applied":"needs_review");
      say(id,result.ok?"Stock adjustment recorded by the existing inventory engine.":"Adjustment not confirmed. Check the inventory audit before retrying.");
    }catch{mark("needs_review");say(id,"Adjustment outcome unknown. Check the inventory audit; do not repeat automatically.");}
    finally{lossPending.current=null;}
  }
  function purchaseReply(id,rows){
    append(id,"Saksh",formatPurchaseDraft(rows),{kind:"purchaseDraft",rows,draftStatus:"ready"});
    patch(id,{view:"purchasing"});
  }
  async function forecast(id){
    if(requests.current.has(id)||requests.current.size>=2){say(id,"A task is already in progress. Try again after it completes.");return;}
    const controller=new AbortController();requests.current.set(id,controller);patch(id,{pending:true});
    try{
      const {data,error}=await supabase.rpc("predictive_purchase_plan_v1",{p_horizon_days:90}).abortSignal(controller.signal);
      if(controller.signal.aborted)return;
      if(error||!Array.isArray(data?.items)){say(id,"Purchase forecast unavailable. Open the planner to check its status.");return;}
      say(id,purchaseSummaryLines(data).join("\n"));
      const rows=purchaseDraftRows(data);
      if(rows.length)purchaseReply(id,rows);
      else say(id,"No eligible recommended case quantities found. Check the planner for details.");
      patch(id,{view:"purchasing"});
    }catch{if(!controller.signal.aborted)say(id,"Unable to read the existing purchase forecast.");}
    finally{if(requests.current.get(id)===controller)requests.current.delete(id);if(!controller.signal.aborted)patch(id,{pending:false});}
  }
  function messageReply(id,text){
    append(id,"Saksh",text,{kind:"telegramDraft",draftStatus:"ready"});
    patch(id,{view:"telegram"});
  }
  function reviewTransfer(id,t){
    if(!visibleRef.current||t.draftStatus!=="ready")return;
    if(t.kind==="purchaseDraft")patch(id,{view:"purchasing",purchaseImport:{id:t.id,rows:t.rows}});
    if(t.kind==="telegramDraft")patch(id,{view:"telegram",telegramImport:{id:t.id,text:t.message}});
    if(t.kind==="financeDraft")patch(id,{view:t.finance.kind==="expense"?"expenses":"payroll",financeImport:{id:t.id,data:t.finance}});
  }
  function financeReply(id,data){
    append(id,"Saksh",formatFinanceDraft(data),{kind:"financeDraft",finance:data,draftStatus:"ready"});
    patch(id,{view:data.kind==="expense"?"expenses":"payroll"});
  }
  async function report(id,intent){
    if(requests.current.has(id)||requests.current.size>=2){say(id,"A task is already running. Try again after it completes.");return;}
    const controller=new AbortController();requests.current.set(id,controller);patch(id,{pending:true});
    try{
      const {from,to}=indiaPeriodRange(intent.period);
      const {data,error}=await supabase.rpc("owner_center_summary",{p_from:from,p_to:to}).abortSignal(controller.signal);
      if(controller.signal.aborted)return;
      if(error||!data||typeof data!=="object"||Array.isArray(data))throw Error("Report unavailable");
      const keys=intent.metric==="sales"||intent.metric==="revenue"?["revenue"]:intent.metric==="expenses"?["expenses"]:intent.metric==="profit"?["gross_profit","operating_profit"]:["revenue","cogs","gross_profit","expenses","operating_profit"];
      const names={revenue:"Net revenue",cogs:"Cost of goods",gross_profit:"Gross profit",expenses:"Expenses",operating_profit:"Operating profit"};
      const money=new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"});
      const lines=keys.filter(k=>data[k]!==null&&data[k]!==undefined&&Number.isFinite(Number(data[k]))).map(k=>names[k]+": "+money.format(Number(data[k])));
      if(lines.length!==keys.length)throw Error("Incomplete report");
      say(id,from+" to "+to+"\n"+lines.join("\n")+"\nSource: existing shop financial summary. No AI calculation.");
      patch(id,{view:"profit",reportTopic:safeReportTopic(intent)});
    }catch{if(!controller.signal.aborted)say(id,"Unable to verify the financial report. Open the existing profit screen.");}
    finally{if(requests.current.get(id)===controller)requests.current.delete(id);if(!controller.signal.aborted)patch(id,{pending:false});}
  }
  function intentReply(id,command,provider){
    const approved=approvedIntentCommand(command);
    if(!approved){say(id,"AI proposed an unsupported command. Use an existing shop control.");return;}
    append(id,"Saksh",approved,{kind:"intentDraft",draftStatus:"ready",provider});
    speak(id,"Proposed command ready. Review it before continuing.");
  }
  async function interpret(id,text,{automatic=false}={}){
    if(requests.current.has(id)||requests.current.size>=2||!session?.access_token||!profile?.shop_id){say(id,"AI request already running or sign-in required.");return;}
    const controller=new AbortController();requests.current.set(id,controller);patch(id,{pending:true});
    try{
      const r=await fetch(DEV+"/functions/v1/saksh-dev",{method:"POST",signal:controller.signal,headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token},body:JSON.stringify({mode:"intent",message:text.slice(0,1500),selected_shop_id:profile.shop_id,scope:"SHOP",...aiContext(id,"intent")})});
      const data=await r.json();observeQuota(data);if(controller.signal.aborted)return;
      if(!r.ok)throw Error(data.error||"AI unavailable");
      if(data.kind==="clarify"){rememberExchange(id,"intent",text,data.question);say(id,data.question);return;}
      if(data.kind!=="command")throw Error("Invalid command");
      const approved=approvedIntentCommand(data.command);
      if(!approved)throw Error("Unsupported AI command");
      rememberExchange(id,"intent",text,approved);
      if(automatic&&visibleRef.current&&activeRef.current===id&&isAutomaticReadOnly(approved)){
        if(requests.current.get(id)===controller)requests.current.delete(id);
        patch(id,{pending:false});
        submit(approved,id,{internal:true});
      }else intentReply(id,approved,data.provider);
    }catch(e){if(!controller.signal.aborted)say(id,"I could not interpret that request. "+String(e.message||"AI unavailable").replace(/[.]+$/,"")+". Try “show dashboard”, “show inventory”, or open a workspace from the menu. No transaction was executed.");}
    finally{if(requests.current.get(id)===controller){requests.current.delete(id);if(!controller.signal.aborted)patch(id,{pending:false});}}
  }
  function useIntent(id,turn){
    if(turn.draftStatus!=="ready"||!approvedIntentCommand(turn.message))return;
    patch(id,t=>({turns:t.turns.map(x=>x.id===turn.id?{...x,draftStatus:"applied"}:x)}));
    submit(turn.message,id);
  }
  async function voiceHelp(id,question,{general=false}={}){
    if(requests.current.has(id)||requests.current.size>=2||!session?.access_token||!profile?.shop_id){say(id,"AI request already running or sign-in required.");return;}
    const controller=new AbortController(),turnId=crypto.randomUUID(),stream={controller,muted:false};
    requests.current.set(id,controller);streams.current.set(id,stream);
    patch(id,{pending:true});
    setThreads(old=>appendTurn(old,id,{id:turnId,role:"Saksh",message:"",kind:"voiceHelp",general,streamState:"streaming"}));
    const update=value=>patch(id,t=>({turns:t.turns.map(x=>x.id===turnId?{...x,...value}:x)}));
    const started=performance.now();let firstTextMs=null,firstSpeechMs=null;
    let answer="",speechBuffer="",completed=false;
    const speakPhrases=(flush=false)=>{
      const next=splitSpeakable(speechBuffer,flush);speechBuffer=next.rest;
      if(!stream.muted)for(const phrase of next.phrases)speak(id,phrase,()=>{if(firstSpeechMs===null&&!stream.muted&&activeRef.current===id){firstSpeechMs=Math.round(performance.now()-started);update({firstSpeechMs});}});
    };
    try{
      const r=await fetch(DEV+"/functions/v1/saksh-dev",{method:"POST",signal:controller.signal,headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token},body:JSON.stringify({mode:general?"voice_chat":"voice_help",message:question.slice(0,500),language:audioPreferences.current.autoReplyLanguage?detectVoiceLanguage(question,voiceSettings.current.language):voiceSettings.current.language,selected_shop_id:profile.shop_id,scope:"SHOP",...aiContext(id,general?"voice_chat":"voice_help")})});
      if(!r.ok){const data=await r.json().catch(()=>null);observeQuota(data);throw Error("Streaming help unavailable");}
      if(!r.headers.get("Content-Type")?.includes("application/x-ndjson"))throw Error("Streaming help unavailable");
      for await(const line of readLines(r.body)){
        if(controller.signal.aborted)throw Error("Cancelled");
        if(!line.trim())continue;
        const event=JSON.parse(line);observeQuota(event);
        if(event.type==="delta"&&typeof event.text==="string"){
          if(firstTextMs===null){firstTextMs=Math.round(performance.now()-started);update({firstTextMs});}
          answer+=event.text;if(answer.length>4000)throw Error("Reply too long");
          update({message:answer});speechBuffer+=event.text;speakPhrases();
        }else if(event.type==="done"){
          completed=true;speakPhrases(true);update({streamState:"complete",provider:event.provider,streamTotalMs:Math.round(performance.now()-started)});break;
        }else if(event.type==="error")throw Error("Stream interrupted");
      }
      if(!completed)throw Error("Incomplete stream");
      if(general)rememberExchange(id,"voice_chat",question,answer);
    }catch{
      stream.muted=true;if(activeRef.current===id)window.speechSynthesis?.cancel();
      update({message:answer||"Voice help unavailable.",streamState:controller.signal.aborted?"cancelled":"failed"});
    }finally{
      if(requests.current.get(id)===controller){requests.current.delete(id);patch(id,{pending:false});}
      if(streams.current.get(id)===stream)streams.current.delete(id);
    }
  }
  function submit(raw,id=activeRef.current,{internal=false}={}){
    if(!visibleRef.current)return;
    if(!internal&&threadsRef.current.find(t=>t.id===id)?.view==="billing"&&isLiveBillUndo(raw)){applyBillingUndo(id,liveBillsRef.current[id]?.revision);patch(id,{draft:""});return;}
    if(!internal&&liveSession.current?.id!==id&&captureWorkspaceNavigation(id,raw)){patch(id,{draft:""});return;}
    if(!internal&&liveSession.current?.id===id&&acceptLiveBillInput(id,raw,{spoken:false})){patch(id,{draft:""});return;}
    if(isBillingWakeCommand(raw)){patch(id,{view:"billing",draft:"",voiceDraft:null});if(!internal)append(id,"You",String(raw));say(id,"Opening billing. No AI call required.");return;}
    if(recallWorkspace(id,raw)){patch(id,{draft:""});return;}
    if(captureExtra(id,raw)){patch(id,{draft:""});return;}
    if(captureCountSheet(id,raw)){patch(id,{draft:""});return;}
    if(openExpenseFromText(id,raw))return;
    if(captureExpenseFields(id,raw)){patch(id,{draft:""});return;}
    if(recallWorkspace(id,raw)){patch(id,{draft:""});return;}
    if(captureProducts(id,raw)){patch(id,{draft:""});return;}
    if(capturePurchase(id,raw)){patch(id,{draft:""});return;}
    const original=tidy(raw).replace(/^hey\s+(?:luna|saksh)[,! ]*/i,"").trim();if(!original)return;
    if(!internal){patch(id,{draft:""});append(id,"You",original);}
    if(/^(?:ai|saksh|hello|hi|hey)$/iu.test(original)){say(id,"I'm here. What would you like to know about your shop?");return;}
    const corrected=smartSpelling?correctedReadRequest(original):null;
    const text=localNaturalCommand(original,{spelling:smartSpelling})||original;
    if(corrected&&text!==original&&!internal)append(id,"Saksh","Understood as: "+corrected+".");
    if(/^(?:prepare|draft)\s+(?:a\s+)?bill\s*:/i.test(text)){
      const rows=parseBillDraft(text);
      if(rows)draftReply(id,rows);
      else say(id,"Use quantity x exact product name, separated by semicolons. Example: prepare bill: 2 x Product A; 1 x Product B.");
      return;
    }
    const help=original.match(/^ai help\s*:\s*(.+)$/isu);
    if(help){void voiceHelp(id,help[1]);return;}
    const chat=original.match(/^ai chat\s*:\s*(.+)$/isu);
    if(chat){if(requiresLocalFinancialReview(chat[1])){say(id,"Keep sensitive shop details out of general AI chat.");return;}void voiceHelp(id,chat[1],{general:true});return;}
    const aiPrefix=text.match(/^(?:ai bill|ai draft|ai बिल|एआई बिल)\s*:\s*(.+)$/isu);
    if(aiPrefix){void aiDraft(id,aiPrefix[1]);return;}
    const ai=text.match(/^ai\s*:\s*(.+)$/isu);
    if(ai){void interpret(id,ai[1]);return;}
    const openView=text.match(/^(?:open|show)\s+(dashboard|billing|inventory|low stock|purchase planner|telegram|staff|payroll|expenses|profit|cameras|camera setup)$/iu);
    if(openView){
      const name=openView[1].toLowerCase();
      if(name==="inventory"||name==="low stock"){openInventory(id,name==="low stock");return;}
      const view=({"low stock":"inventory","purchase planner":"purchasing","camera setup":"cameraSetup"})[name]||name;
      patch(id,{view,stockFilter:"",lowOnly:name==="low stock"});
      say(id,"Opening "+name+". Existing shop controls remain in place.");return;
    }
    const extra=extraView(text);
    if(extra){patch(id,{view:extra});say(id,"Opening "+EXTRA_VIEWS[extra]+". Existing approval and transaction controls remain in place.");return;}
    const tg=telegramDraft(text);
    if(tg){messageReply(id,tg);return;}
    if(/^(?:what should i order|what to order|reorder recommendations|prepare purchase order|purchase recommendations)$/iu.test(text)){void forecast(id);return;}
    const purchase=text.match(/^(?:prepare purchase|draft purchase)\s*:\s*([\s\S]+)$/iu);
    if(purchase){const rows=parsePurchaseDraft(purchase[1]);if(rows)purchaseReply(id,rows);else say(id,"Use case quantity x exact product name, separated by semicolons.");return;}
    const finance=parseFinanceDraft(text,indiaDateKey());
    if(finance){financeReply(id,finance);return;}
    const reportCommand=reportIntent(text)||followupReport(original,threadsRef.current.find(t=>t.id===id)?.reportTopic);
    if(reportCommand){void report(id,reportCommand);return;}
    const adminView=[
      [/^(?:show |open )?(?:staff|employees|staff performance|employee performance)$/iu,"staff","Opening the existing staff performance screen."],
      [/^(?:show |open )?(?:payroll|salary|salaries)$/iu,"payroll","Opening payroll. Salary and advance payments require the existing payroll workflow."],
      [/^(?:show |open )?(?:expenses|expense management)$/iu,"expenses","Opening the existing expense management screen."],
      [/^(?:show |open )?(?:profit|profit report|business profit)$/iu,"profit","Opening the existing profit report."],
      [/^(?:show |open )?(?:camera wall|cameras|cctv|live cameras)$/iu,"cameras","Opening live cameras using the existing local relay."],
      [/^(?:show |open )?(?:camera setup|counter watch|camera settings)$/iu,"cameraSetup","Opening local camera configuration and counter watch."],
      [/^(?:show |open )?(?:product photos|teach products)$/iu,"productPhotos","Opening product training. DEV saves vectors, not image files."],
      [/^(?:show |open )?(?:camera billing|camera product suggestions)$/iu,"billing","Opening billing. Enable the local camera suggestion preview below."]
    ].find(([pattern])=>pattern.test(text));
    if(adminView){patch(id,{view:adminView[1]});say(id,adminView[2]);return;}
    const op=operationIntent(text);
    if(op){
      if(op.type==="stockQuery"){showStock(id,op.query);return;}
      if(op.type==="loss"){lossDraft(id,op);return;}
      if(op.type==="lowStock"||op.type==="inventory"){openInventory(id,op.type==="lowStock");return;}
      patch(id,{view:op.type,stockFilter:"",lowOnly:false});
      say(id,op.type==="inventory"?"Opening current stock. Scans search inventory instead of adding to the bill.":op.type==="purchasing"?"Opening the existing purchase planner. Review orders before creating or sending them.":"Opening the existing Telegram settings and message workflow. Choose recipients before sending.");
      return;
    }
    const next=parseSakshCommand(text);
    if(next.type==="dashboard"){patch(id,{view:"dashboard"});say(id,"Opening the existing owner dashboard.");return;}
    if(next.type==="billing"){patch(id,{view:"billing"});say(id,"Billing workspace ready. Scan a product or say its exact catalogue name.");return;}
    if(next.type==="review"){patch(id,{view:"billing"});say(id,"Review the shared cart and payment, then use the existing confirmation or print control.");return;}
    if(["search","add","payment"].includes(next.type)){
      if(cartPending.current){say(id,"Another counter command is being processed. Try again after it finishes.");return;}
      const event={...next,id:crypto.randomUUID(),threadId:id};
      cartPending.current=event.id;
      patch(id,{view:"billing"});setCommand(event);return;
    }
    if(internal){say(id,"I could not map that approved command to a shop operation. Use the workspace menu.");return;}
    if(requiresLocalFinancialReview(original)){say(id,"For that request, open the relevant financial or transaction workspace. I will not send sensitive payment, employee or credential details to an AI provider.");return;}
    void interpret(id,original,{automatic:true});
  }
  function applyDraft(id,turn){
    if(!visibleRef.current||cartPending.current||turn.draftStatus!=="ready")return;
    const event={type:"draft",rows:turn.rows,id:crypto.randomUUID(),threadId:id,draftId:turn.id};
    cartPending.current=event.id;
    patch(id,t=>({view:"billing",turns:t.turns.map(x=>x.id===turn.id?{...x,draftStatus:"applying"}:x)}));
    setCommand(event);
  }
  function onCounterResult(message,ok=false){
    if(!command||cartPending.current!==command.id)return;
    cartPending.current=null;
    // POS explicitly rejected the draft before modifying its cart. Restore only
    // the exact empty revision we created for this handoff, never a newer draft.
    const id=command.threadId,latest=liveBillsRef.current[id];
    const restore=!ok&&Number.isSafeInteger(command.liveRevision)&&latest?.revision===command.liveRevision&&!latest.rows.length&&latest.status==="empty"&&activeRef.current===id&&visibleRef.current&&threadsRef.current.find(t=>t.id===id)?.view==="billing";
    if(restore){
      saveLiveBill(id,{revision:latest.revision+1,rows:command.rows,status:"ready",notice:message+" Edit the draft and review again."});
    }
    if(command.draftId)patch(id,t=>({turns:t.turns.map(x=>x.id===command.draftId?{...x,draftStatus:ok?"applied":restore?"superseded":"ready"}:x)}));
    say(id,message);setCommand(null);
  }
  function correctReply(id,edit){
    if(!edit)return;
    const original=threads.find(t=>t.id===id)?.turns.find(t=>t.id===edit.id&&t.role==="Saksh");
    const text=String(edit.text||"").trim();
    if(!original||!text||text===original.message||text.length>4000)return;
    setThreads(old=>addCorrection(old,id,edit.id,text,crypto.randomUUID()));
    if(original.kind==="intentDraft"&&original.draftStatus==="ready"){
      patch(id,t=>({turns:t.turns.map(x=>x.id===original.id?{...x,draftStatus:"superseded"}:x)}));
      intentReply(id,text,"edited");return;
    }
    if(original.kind==="financeDraft"&&original.draftStatus==="ready"){
      patch(id,t=>({turns:t.turns.map(x=>x.id===original.id?{...x,draftStatus:"superseded"}:x),financeImport:null}));
      const draft=parseFinanceDraft(text,indiaDateKey());
      if(draft)financeReply(id,draft);else say(id,"Invalid financial draft. Previous draft superseded. Use the displayed field format.");
      return;
    }
    if(["purchaseDraft","telegramDraft"].includes(original.kind)&&original.draftStatus==="ready"){
      patch(id,t=>({turns:t.turns.map(x=>x.id===original.id?{...x,draftStatus:"superseded"}:x),...(original.kind==="purchaseDraft"?{purchaseImport:null}:{telegramImport:null})}));
      if(original.kind==="telegramDraft"){messageReply(id,text);return;}
      const rows=parsePurchaseDraft(text);if(rows)purchaseReply(id,rows);else say(id,"Use case quantity x exact product name. Previous draft superseded.");
      return;
    }
    if(original.kind==="lossDraft"&&original.draftStatus==="ready"){
      patch(id,t=>({turns:t.turns.map(x=>x.id===original.id?{...x,draftStatus:"superseded"}:x)}));
      const intent=operationIntent(text);
      if(intent?.type==="loss")lossDraft(id,intent);else say(id,"Use broken, damaged or missing: quantity x exact product name.");
      return;
    }
    if(original.kind==="billDraft"&&original.draftStatus==="ready"){
      patch(id,t=>({turns:t.turns.map(x=>x.id===original.id?{...x,draftStatus:"superseded"}:x)}));
      const rows=parseBillDraft(text);
      if(rows)draftReply(id,rows);
      else void aiDraft(id,text);
      return;
    }
    if(threadsRef.current.find(t=>t.id===id)?.view==="productSheet"){captureProducts(id,text);return;}
    if(threadsRef.current.find(t=>t.id===id)?.view==="purchaseSheet"){capturePurchase(id,text);return;}
    say(id,"Correction received as a new user message. No stock, payment or completed transaction has been changed.");
  }
  function flagIncompleteWorkspace(session,message){
    const id=session.id,t=threadsRef.current.find(t=>t.id===id),view=voiceWorkspaceView(session,t);
    if(view==="productSheet")flagProductSpeech(id,message);
    else if(view==="purchaseSheet")changePurchase(id,d=>flagPurchaseInstruction(d,message));
    else if(["countSheet","payrollSheet","orderSheet"].includes(view))patch(id,x=>x[view]?.status==="editing"?{[view]:{...x[view],revision:x[view].revision+1,unresolved:true,notice:message}}:{});
    else if(view==="expenses")queueExpenseField(id,"correction: incomplete instruction");
    else if(view==="billing"||view==="home"){const old=liveBillsRef.current[id]||emptyLiveBill();if(old.speechReview){setVoiceNotice(old.speechReview.notice);return;}saveLiveBill(id,{...old,revision:old.revision+1,status:"clarify",notice:message},{keepUndo:true});}
    setVoiceNotice(message);
  }
  function stopVoice(keepSession=false){
    stopBarge();
    clearMicStartWatchdog();clearBillingFragment(liveSession.current);releaseLiveCapture(liveSession.current);setMicHealth(null);setMicLevel(null);setSpeechHints(null);
    if(!keepSession){
      if(liveSession.current&&liveSpeechBusy.current)flagIncompleteWorkspace(liveSession.current,"Listening stopped during speech. Repeat or verify the current draft.");
      liveSession.current=null;liveSpeechBusy.current=false;setLiveBilling(false);setFollowing(false);setHeard([]);voiceSessionUntil.current=0;wakeRequired.current=true;setVoiceSession(false);interruptSpeech();}
    voiceEpoch.current++;
    clearTimeout(voiceTimer.current);
    clearTimeout(voiceCommitTimer.current);
    voiceTimer.current=null;voiceCommitTimer.current=null;
    const r=recognition.current;recognition.current=null;
    try{r?.abort();}catch{}releaseRecognitionAudio(r);
    setListening(false);setVoiceMode("off");setInterim("");setLivePreview(null);
  }
  async function startLiveRecognition(sessionState){
    if(liveSession.current!==sessionState)return;
    if(!visibleRef.current||document.hidden||activeRef.current!==sessionState.id||Date.now()>=sessionState.until){stopVoice();return;}
    const Speech=sessionState.online?OnlineSpeech:window.SpeechRecognition||window.webkitSpeechRecognition;
    if(!Speech){stopVoice();setPackRecovery({language:sessionState.language,unsupported:true});setVoiceNotice("Local speech recognition unavailable.");return;}
    const epoch=++voiceEpoch.current,r=new Speech();
    const valid=()=>liveSession.current===sessionState&&voiceEpoch.current===epoch&&activeRef.current===sessionState.id&&visibleRef.current&&!document.hidden&&Date.now()<sessionState.until;
    if(!("processLocally" in r)||typeof Speech.available!=="function"){stopVoice();setPackRecovery({language:sessionState.language,unsupported:true});setVoiceNotice("On-device speech is unsupported by this browser. Use an updated supported browser or type a command. No cloud fallback.");return;}
    setVoiceMode("checking");
    const options={langs:[sessionState.language],processLocally:true};
    const recover=(message,unsupported=false)=>{if(valid()){stopVoice();setPackRecovery({language:sessionState.language,unsupported});setVoiceNotice(message);}};
    try{
      let availability=await Speech.available(options);
      if(!valid())return;
      // Browsers offer Hindi but not Indian English or Marathi on the device.
      if(availability==="unavailable"&&["en-IN","mr-IN"].includes(sessionState.language)){
        const hindi=await Speech.available({...options,langs:["hi-IN"]});
        if(!valid())return;
        if(hindi!=="unavailable"){
          sessionState.notice=LANGS[sessionState.language]+" is not available on this browser, so Luna is listening in Hindi.";
          sessionState.language="hi-IN";options.langs=["hi-IN"];setLanguage("hi-IN");availability=hindi;
        }
      }
      if(availability!=="available"){
        const canInstall=typeof Speech.install==="function"&&["downloadable","downloading"].includes(availability);
        if(!canInstall){recover(availability==="unavailable"?"Local recognition is unavailable for "+LANGS[sessionState.language]+". Try another language.":"Local pack cannot be installed by this browser.");return;}
        if(!sessionState.allowPackInstall){recover("Local language pack is not ready. Retry microphone setup.");return;}
        sessionState.allowPackInstall=false;
        setVoiceNotice("Downloading local "+LANGS[sessionState.language]+" speech pack… No audio is being recorded.");
        const installed=await Speech.install(options);
        if(!valid())return;
        if(!installed){recover("Language pack installation did not finish. Retry setup or try another language.");return;}
        availability=await Speech.available(options);
        if(!valid())return;
        if(availability!=="available"){recover("Language pack is not ready yet. Retry setup.");return;}
      }
    }catch(e){recover(e?.name==="NotAllowedError"?"Browser blocked local pack setup. Retry setup and allow the download, or use another browser.":"Could not prepare the local speech pack. Retry setup.");return;}
    if(!valid())return;
    setPackRecovery(null);setVoiceNotice(sessionState.notice||"");sessionState.notice="";
    recognition.current=r;r.processLocally=true;r.lang=sessionState.language;r.continuous=true;r.interimResults=true;r.maxAlternatives=3;
    setSpeechHints(sessionState.hintsDisabled?{status:"unavailable",count:0}:configureSpeechHints(r,window.SpeechRecognitionPhrase,hintsRef.current));
    const seen=new Set();
    let speechStartedAt=null,firstTranscriptMs=null,speechEndedAt=null,recognizerStartedAt=performance.now(),hadFinal=false;
    const current=()=>valid()&&recognition.current===r;
    r.onstart=()=>{if(current()){
      clearMicStartWatchdog();recognizerStartedAt=performance.now();
      if(sessionState.restartAt!=null){
        const restartMs=Math.round(recognizerStartedAt-sessionState.restartAt);
        sessionState.restartAt=null;
        setVoiceLatency(old=>({...(old?.id===sessionState.id?old:{id:sessionState.id,processingMs:null,firstTranscriptMs:null,finalWaitMs:null}),restartMs}));
      }
      setListening(true);setVoiceMode(sessionState.awaitWake?"standby":"liveBilling");
    }};
    r.onspeechstart=()=>{if(current()&&!sessionState.awaitWake&&!sessionState.counter){speechStartedAt=performance.now();firstTranscriptMs=null;speechEndedAt=null;liveSpeechBusy.current=true;setInterim(sessionState.requireWake?"":"Listening…");setLivePreview(null);}};
    r.onspeechend=()=>{if(current()&&!sessionState.awaitWake)speechEndedAt=performance.now();};
    r.onresult=e=>{
      if(!current())return;
      let partial="",finals=[];
      for(let i=e.resultIndex;i<e.results.length;i++){
        const item=e.results[i],text=item[0]?.transcript||"";
        if(item.isFinal){if(!seen.has(i)){seen.add(i);finals.push({text,alternatives:Array.from(item).slice(0,3).map(a=>({transcript:a.transcript,confidence:a.confidence}))});}}
        else partial+=text+" ";
      }
      // People keep talking, so half-heard speech must not lock the draft.
      if(sessionState.counter){
        for(const final of finals)if(current())liveInputRef.current(sessionState.id,final.text,{alternatives:final.alternatives});
        hadFinal||=finals.length>0;return;
      }
      const receivedAt=performance.now();
      if(speechStartedAt!==null&&firstTranscriptMs===null&&(partial.trim()||finals.length))firstTranscriptMs=Math.max(0,Math.round(receivedAt-speechStartedAt));
      // A completed utterance is not an interrupted partial when it switches workspace.
      liveSpeechBusy.current=Boolean(partial.trim());
      // Final commands remain authoritative. A provisional preview is pure and never dispatches.
      for(let final of finals){
        if(!current())break;
        const view=voiceWorkspaceView(sessionState,threadsRef.current.find(t=>t.id===sessionState.id));
        const fragment=sessionState.fragment;
        const catalogue=speechCatalogueRef.current;
        if(fragment){
          clearBillingFragment(sessionState);
          const combined=joinBillingFinal(fragment,final,Date.now());
          if(combined){
            // Only join an independently verified catalogue instruction. Never
            // make a product from unrecognized background speech.
            const state=liveBillsRef.current[sessionState.id]||emptyLiveBill();
            const wake=extractWakePhrase(combined.text),command=counterBillInstruction(wake.detected?wake.command:combined.text,state,catalogue.products,catalogue.aliases,view==="billing");
            const revised=reviseLiveBill(state,command,catalogue.products,catalogue.aliases);
            if(catalogue.ready&&!state.speechReview&&revised.status==="ready"&&revised.rows.every(row=>matchingLiveProducts(row.query,catalogue.products,catalogue.aliases).length||suggestBillProducts(row.query,catalogue.products,catalogue.aliases).length)){
              final=combined;
            }else{
              flagIncompleteWorkspace(sessionState,"Incomplete billing instruction. Repeat the full product and quantity.");
              continue;
            }
          }else{
            flagIncompleteWorkspace(sessionState,"Previous speech fragment was incomplete. Repeat the full instruction.");
          }
        }
        if((sessionState.requireWake||sessionState.awaitWake)&&!hasCounterWake(final.text))continue;
        if((view==="home"||view==="billing")&&catalogue.ready&&!liveBillsRef.current[sessionState.id]?.speechReview&&incompleteBillingFinal(final.text,view==="billing")){
          sessionState.fragment={...final,until:Date.now()+BILLING_FRAGMENT_MS};
          clearTimeout(fragmentTimer.current);
          fragmentTimer.current=setTimeout(()=>{
            if(!current()||!sessionState.fragment)return;
            clearBillingFragment(sessionState);liveSpeechBusy.current=false;setInterim("");setLivePreview(null);
            flagIncompleteWorkspace(sessionState,"Incomplete billing instruction. Repeat the full product and quantity.");
          },BILLING_FRAGMENT_MS);
          continue;
        }
        liveInputRef.current(sessionState.id,final.text,{alternatives:final.alternatives});
      }
      if(!current())return;
      const rawPending=partial.trim();
      const pending=sessionState.fragment?sessionState.fragment.text+(rawPending?" "+rawPending:""):sessionState.awaitWake?"":sessionState.requireWake&&!hasCounterWake(rawPending)?"":rawPending;
      liveSpeechBusy.current=Boolean(pending);setInterim(old=>old===pending?old:pending);
      const preview=pending&&!sessionState.fragment?previewInputRef.current(sessionState.id,pending):null;
      setLivePreview(old=>{const next=preview?{id:sessionState.id,...preview}:null;return JSON.stringify(old)===JSON.stringify(next)?old:next;});
      if(finals.length)hadFinal=true;
      if(preview||finals.length){
        const processingMs=Math.round((performance.now()-receivedAt)*10)/10;
        const finalWaitMs=finals.length&&speechEndedAt!==null?Math.max(0,Math.round(receivedAt-speechEndedAt)):null;
        const firstMs=firstTranscriptMs;
        setVoiceLatency(old=>({id:sessionState.id,processingMs,firstTranscriptMs:firstMs,finalWaitMs,restartMs:old?.id===sessionState.id?old.restartMs:null}));
      }
      if(finals.length&&!pending){speechStartedAt=null;firstTranscriptMs=null;speechEndedAt=null;}
    };
    r.onerror=e=>{
      if(!current())return;
      if(e.error==="no-speech"||e.error==="aborted")return;
      if(e.error==="phrases-not-supported"&&!sessionState.hintsDisabled){
        clearMicStartWatchdog();sessionState.hintsDisabled=true;
        if(liveSpeechBusy.current||sessionState.fragment)flagIncompleteWorkspace(sessionState,"Speech interrupted. Repeat the current instruction.");
        clearBillingFragment(sessionState);liveSpeechBusy.current=false;setInterim("");setLivePreview(null);
        recognition.current=null;try{r.abort();}catch{}
        setListening(false);setSpeechHints({status:"unavailable",count:0});setVoiceMode("checking");
        clearTimeout(voiceTimer.current);voiceTimer.current=setTimeout(()=>{if(valid())void startLiveRecognition(sessionState);},100);
        return;
      }
      stopVoice();setVoiceNotice("Live billing microphone stopped: "+e.error);
    };
    r.onend=()=>{
      if(!current())return;
      clearMicStartWatchdog();
      const wasIncomplete=Boolean(sessionState.fragment)||(!sessionState.requireWake&&liveSpeechBusy.current);
      clearBillingFragment(sessionState);
      if(sessionState.capture&&!reusableMicrophone(sessionState.capture,sessionState.deviceId))releaseLiveCapture(sessionState);
      recognition.current=null;releaseRecognitionAudio(r);setListening(false);liveSpeechBusy.current=false;setInterim("");setLivePreview(null);
      if(wasIncomplete)flagIncompleteWorkspace(sessionState,"Incomplete speech. Repeat or verify the current draft.");
      const restart=localRecognitionRestart({elapsedMs:performance.now()-recognizerStartedAt,rapidEnds:sessionState.rapidEnds,hadFinal});
      sessionState.rapidEnds=restart.rapidEnds;
      if(restart.stop){stopVoice();setVoiceNotice("Local microphone repeatedly stopped. Your draft is retained; use Speak to retry or type the correction.");return;}
      sessionState.restartAt=performance.now();setVoiceMode("checking");
      clearTimeout(voiceTimer.current);voiceTimer.current=setTimeout(()=>{if(valid())void startLiveRecognition(sessionState);},restart.delayMs);
    };
    clearMicStartWatchdog();micStartWatchdog.current=localMicStartWatchdog(current,()=>{stopVoice();setVoiceNotice("Microphone did not start. Your draft is retained. Check browser permission or the selected device, then press Speak to retry.");});
    void startLiveMicrophone(r,sessionState,current);
  }
  function switchLiveLanguage(next){
    const sessionState=liveSession.current;
    if(!Object.hasOwn(LANGS,next)||!sessionState||!visibleRef.current||document.hidden||activeRef.current!==sessionState.id||liveSpeechBusy.current||sessionState.fragment||sessionState.language===next)return;
    voiceEpoch.current++;clearMicStartWatchdog();clearTimeout(voiceTimer.current);clearBillingFragment(sessionState);
    const old=recognition.current;recognition.current=null;try{old?.abort();}catch{}releaseRecognitionAudio(old);
    releaseLiveCapture(sessionState);setMicHealth(null);setMicLevel(null);setSpeechHints(null);
    sessionState.language=next;sessionState.allowPackInstall=true;sessionState.rapidEnds=0;sessionState.hintsDisabled=false;sessionState.restartAt=null;
    setLanguage(next);setPackStatus("");setListening(false);setInterim("");setLivePreview(null);setVoiceMode("checking");
    void startLiveRecognition(sessionState);
  }
  function beginLiveBilling(awaitWake=false,languageOverride=null,{counter=false,online=onlineHearing}={}){
    if(liveSession.current||recognition.current||voiceMode==="checking"){stopVoice();return;}
    if(!recoveryReady||!visibleRef.current||document.hidden||packInstalling)return;
    setPackRecovery(null);stopVoice();setVoiceLatency(null);setSpeechEnabled(false);window.speechSynthesis?.cancel();
    if(languageOverride)setLanguage(languageOverride);
    const id=activeRef.current,now=Date.now();
    const sessionState={id,language:languageOverride||voiceSettings.current.language,awaitWake,requireWake:!counter&&audioPreferences.current.requireCounterWake,counter,online,last:null,enhancedMic:online||audioPreferences.current.enhancedMic,deviceId:audioPreferences.current.micDevice,capture:null,fragment:null,hintsDisabled:false,allowPackInstall:true,rapidEnds:0,restartAt:null,until:now+(counter?43200000:300000),hardUntil:now+(counter?43200000:1800000),purchaseTarget:threadsRef.current.find(t=>t.id===id)?.view==="purchaseSheet",productTarget:threadsRef.current.find(t=>t.id===id)?.view==="productSheet"};
    liveSession.current=sessionState;setLiveBilling(true);setFollowing(counter);setAsks([]);
    if(counter){sessionState.targetView="billing";patch(id,{view:"billing"});}
    if(!liveBillsRef.current[id])saveLiveBill(id,emptyLiveBill());
    setVoiceNotice(counter?"Following the counter conversation.":awaitWake?"Waiting locally for Hey Luna.":"Listening silently. Say a bill and correct it naturally.");
    void startLiveRecognition(sessionState);
  }
  useEffect(()=>{
    if(!liveBilling)return;
    const timer=setInterval(()=>{
      if(liveSession.current&&Date.now()>=liveSession.current.until){
        stopVoice();setVoiceNotice("Listening ended after inactivity or the session limit. Your draft is retained.");
      }
    },500);
    return()=>clearInterval(timer);
  },[liveBilling]);
  function reviewLiveBill(id,revision){
    if(!visibleRef.current||activeRef.current!==id||document.hidden||liveSpeechBusy.current||cartPending.current||requests.current.has(id)||loadingData||dataError)return;
    if(liveBillsRef.current[id]?.recovered||threadsRef.current.find(t=>t.id===id)?.view!=="billing")return;
    const resolved=resolveLiveBill(liveBillsRef.current[id],products,revision,billingAliases);
    if(!resolved.ok){setVoiceNotice(resolved.error);return;}
    // One explicit button transfers the latest verified revision into the existing POS cart.
    // Keep the existing POS stock, price, shift, checkout and payment guards.
    const turnId=crypto.randomUUID();
    const event={type:"draft",rows:resolved.rows,id:crypto.randomUUID(),threadId:id,draftId:turnId,liveRevision:revision+1};
    if(!retireDraft(window.sessionStorage,recoveryKey,liveBillsRef.current[id]?.recoveryId)){setVoiceNotice("Cannot safely retire the saved bill. Keep the draft open and check browser storage.");return;}
    cartPending.current=event.id;
    setAsks([]);
    if(liveSession.current?.counter)liveSession.current.last=null;else stopVoice();
    saveLiveBill(id,{...emptyLiveBill(),revision:revision+1},{alreadyRetired:true});
    setThreads(old=>patchThread(appendTurn(old,id,{id:turnId,role:"Saksh",message:formatBillDraft(resolved.rows),kind:"billDraft",rows:resolved.rows,draftStatus:"applying"}),id,{view:"billing"}));
    setCommand(event);
    setVoiceNotice("Adding the latest reviewed quantities to the cart. Checkout remains manual.");
  }
  async function startVoice(wake=false,followup=false){
    if(liveSession.current||recognition.current||voiceMode==="checking"){stopVoice();return;}
    const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
    const origin=activeRef.current;
    if(!Speech){setVoiceNotice("Speech recognition is unavailable in this browser. Use text commands.");return;}
    stopBarge();
    if(!wake&&!followup)cancelVoiceReply(origin);
    const epoch=++voiceEpoch.current;
    const r=new Speech();
    let state=followup?"awake":wake?"standby":"push",finished=false;
    const segments=[];let unresolvedPartial=false;
    setVoiceNotice("");setInterim("");
    if(wake||followup){
      // No cloud fallback for standby microphone. Require browser on-device recognition.
      if(!("processLocally" in r)||typeof Speech.available!=="function"){
        stopVoice();setVoiceNotice("On-device listening is not supported by this browser. Push-to-talk remains available.");return;
      }
      setVoiceMode("checking");
      try{
        const available=await Speech.available({langs:[language],processLocally:true});
        if(epoch!==voiceEpoch.current||!visibleRef.current||document.hidden)return;
        if(available!=="available"){stopVoice();setVoiceNotice("The on-device language pack is not available ("+available+"). Use push-to-talk or install the pack using your browser settings.");return;}
        r.processLocally=true;
      }catch{if(epoch===voiceEpoch.current){stopVoice();setVoiceNotice("Could not verify on-device recognition. Standby microphone not started.");}return;}
    }
    if(epoch!==voiceEpoch.current||!visibleRef.current||document.hidden)return;
    window.speechSynthesis?.cancel();
    recognition.current=r;
    r.lang=language;r.continuous=wake||followup;r.interimResults=true;r.maxAlternatives=1;
    const valid=()=>recognition.current===r&&epoch===voiceEpoch.current&&visibleRef.current&&!document.hidden&&activeRef.current===origin;
    const timeout=(ms)=>{clearTimeout(voiceTimer.current);voiceTimer.current=setTimeout(()=>{if(valid()){const keep=voiceSessionUntil.current>Date.now();wakeRequired.current=true;stopVoice(keep);setVoiceNotice(keep?"Waiting for Hey Luna again.":"Voice session ended. Enable listening again when ready.");}},ms);};
    r.onstart=()=>{if(!valid())return;setListening(true);setVoiceMode(state);timeout(followup?Math.min(30000,Math.max(1000,voiceSessionUntil.current-Date.now())):wake?600000:30000);};
    function finishTranscript(){
      if(!valid()||finished)return;
      const command=joinVoiceSegments(segments);
      if(!command)return;
      finished=true;
      const sessionActive=voiceSessionUntil.current>Date.now();
      const help=voicePreferences.current.handsFreeHelp?voiceHelpQuery(command):null;
      const fullLength=segments.map(x=>String(x||"").trim()).join(" ").length;
      const handsFree=!unresolvedPartial&&fullLength<=500&&sessionActive&&(wake||followup)&&(canAutoSubmitVoice(command)||Boolean(help))&&!requests.current.has(origin)&&!cartPending.current&&!lossPending.current;
      wakeRequired.current=false;
      stopVoice(sessionActive);
      if(handsFree){
        setVoiceNotice(help?"Streaming app guidance.":"Read-only voice command submitted.");
        submitRef.current(help?(help.match(/^ai help\s*:/iu)?help:"AI help: "+help):command,origin);
      }else{
        patch(origin,{voiceDraft:command});
        setVoiceNotice("Voice captured. Check the transcription and send it when ready.");
        if(sessionActive)speak(origin,"Please review the captured command before sending.");
      }
    }
    r.onresult=e=>{
      if(!valid()||finished)return;
      clearTimeout(voiceCommitTimer.current);
      let partial="";
      for(let i=e.resultIndex;i<e.results.length;i++){
        const result=e.results[i],text=result[0]?.transcript||"";
        if(!result.isFinal){if(state!=="standby")partial+=text+" ";continue;}
        if(state==="review"){segments.push(text);continue;}
        const next=voiceFinal(state,text);state=next.state;
        if(state==="awake"){wakeRequired.current=false;setVoiceMode("awake");setVoiceNotice("I am listening. Say your command.");timeout(20000);}
        if(state==="review"&&next.command){segments.push(next.command);setVoiceMode("awake");}
      }
      unresolvedPartial=Boolean(partial.trim());
      setInterim(joinVoiceSegments([...segments,partial]));
      if(segments.length&&!partial.trim())voiceCommitTimer.current=setTimeout(finishTranscript,850);
    };
    r.onerror=e=>{if(valid()){const retry=e.error==="no-speech"&&voiceSessionUntil.current>Date.now();if(retry)wakeRequired.current=true;stopVoice(retry);if(e.error!=="aborted")setVoiceNotice(retry?"Waiting for Hey Luna again.":"Speech recognition stopped: "+e.error);}};
    r.onend=()=>{if(recognition.current===r){if(segments.length&&valid()){finishTranscript();return;}const keep=voiceSessionUntil.current>Date.now();stopVoice(keep);if(!finished)setVoiceNotice(keep?"Listening will resume.":"Listening ended. Enable again to continue.");}};
    void startRecognitionAudio(r,valid,()=>{stopVoice();setVoiceNotice("Could not start microphone. Try disabling enhanced microphone input.");});
  }
  function beginVoiceSession(){
    if(liveSession.current||voiceSession||recognition.current||voiceMode==="checking"){stopVoice();return;}
    if(!visibleRef.current||document.hidden)return;
    wakeRequired.current=true;voiceSessionUntil.current=Date.now()+300000;setVoiceSession(true);setSpeechEnabled(true);
    void startVoice(true);
  }
  useEffect(()=>{
    if(!voiceSession)return;
    const timeout=setTimeout(()=>{stopVoice();setVoiceNotice("Five-minute local voice session ended.");},Math.max(0,voiceSessionUntil.current-Date.now()));
    return()=>clearTimeout(timeout);
  },[voiceSession]);
  useEffect(()=>{
    if(!active||!voiceSession||voiceMode!=="off"||typeof thread.voiceDraft==="string")return;
    const timer=setInterval(()=>{
      if(voiceSessionUntil.current<=Date.now()){stopVoice();return;}
      if(!recognition.current&&canContinueVoice({visible:visibleRef.current&&!document.hidden,expired:false,pending:requests.current.has(thread.id),reviewing:typeof thread.voiceDraft==="string",speaking:Boolean(window.speechSynthesis?.speaking||window.speechSynthesis?.pending),counterBusy:Boolean(cartPending.current||lossPending.current)})){
        clearInterval(timer);void startVoice(wakeRequired.current,!wakeRequired.current);
      }
    },350);
    return()=>clearInterval(timer);
  },[active,voiceSession,voiceMode,thread.id,thread.voiceDraft,thread.pending]);
  // Optional on-device wake phrase interruption while the assistant is speaking.
  // Never feed interruption transcripts to the command engine or external services.
  useEffect(()=>{
    if(!active||!voiceSession||!bargeEnabled||voiceMode!=="off"||typeof thread.voiceDraft==="string"){stopBarge();return;}
    const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(!Speech||typeof Speech.available!=="function"){setBargeStatus("Local interruption unavailable.");return;}
    let disposed=false,localAvailable=false,blocked=false,nextTry=0;
    const origin=thread.id;
    Speech.available({langs:[language],processLocally:true}).then(result=>{
      if(disposed)return;
      localAvailable=result==="available";
      setBargeStatus(localAvailable?"Say Hey Luna, stop, during a reply.":"Install the local language pack for interruption.");
    }).catch(()=>{if(!disposed)setBargeStatus("Local interruption unavailable.");});
    const tick=()=>{
      const speaking=Boolean(window.speechSynthesis?.speaking||window.speechSynthesis?.pending);
      const eligible=canMonitorInterruption({enabled:bargeEnabled,visible:visibleRef.current&&!document.hidden&&activeRef.current===origin,expired:voiceSessionUntil.current<=Date.now(),speaking,recognizing:Boolean(recognition.current),checking:voiceMode==="checking",localAvailable,blocked});
      if(!eligible){stopBarge();return;}
      if(bargeRecognition.current||Date.now()<nextTry)return;
      const r=new Speech();
      if(!("processLocally" in r)){blocked=true;setBargeStatus("Local interruption unavailable.");return;}
      r.processLocally=true;r.lang=language;r.continuous=true;r.interimResults=false;r.maxAlternatives=1;
      bargeRecognition.current=r;
      const valid=()=>!disposed&&bargeRecognition.current===r&&activeRef.current===origin&&visibleRef.current&&!document.hidden&&voiceSessionUntil.current>Date.now();
      r.onresult=e=>{
        if(!valid())return;
        for(let i=e.resultIndex;i<e.results.length;i++){
          const result=e.results[i];
          if(result.isFinal&&(isVoiceInterrupt(result[0]?.transcript)||(bareStop&&isBareVoiceStop(result[0]?.transcript)))){
            cancelVoiceReply(origin);stopBarge();setBargeStatus("Reply interrupted. Listening resumes.");return;
          }
        }
      };
      r.onerror=e=>{
        if(!valid())return;
        if(!["no-speech","aborted"].includes(e.error)){blocked=true;setBargeStatus("Interruption unavailable: "+e.error);}
        nextTry=Date.now()+1500;stopBarge();
      };
      r.onend=()=>{releaseRecognitionAudio(r);if(bargeRecognition.current===r){bargeRecognition.current=null;nextTry=Date.now()+1500;}};
      void startRecognitionAudio(r,valid,()=>{blocked=true;stopBarge();setBargeStatus("Could not start local interruption.");});
    };
    const timer=setInterval(tick,250);
    return()=>{disposed=true;clearInterval(timer);stopBarge();};
  },[active,voiceSession,bargeEnabled,bareStop,enhancedMic,voiceMode,language,thread.id,thread.voiceDraft]);
  useEffect(()=>{if(thread.view!=="billing")setVisionOpen(false);},[thread.view]);
  async function smoke(id,provider=null){
    if(requests.current.has(id)||!session?.access_token||!profile?.shop_id)return;
    if(requests.current.size>=2){say(id,"Two AI tests are already in progress. Use another local task or retry after one completes.");return;}
    const controller=new AbortController();requests.current.set(id,controller);
    patch(id,{pending:true});
    append(id,"You",provider?"Run synthetic OpenRouter connectivity test":"Run synthetic AI connectivity test");
    try{
      const res=await fetch(DEV+"/functions/v1/saksh-dev",{method:"POST",signal:controller.signal,headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token},body:JSON.stringify({mode:"smoke",selected_shop_id:profile.shop_id,...(provider?{test_provider:provider}:{}),...requestContext(workspaceSessionId,id,[],"smoke")})});
      const result=await res.json();observeQuota(result);
      if(!res.ok)throw Error(result.error||"Synthetic test failed");
      if(provider&&(result.provider!==provider||result.synthetic!==true))throw Error("Requested provider was not verified.");
      if(!controller.signal.aborted)say(id,(provider?"Synthetic OpenRouter test: ":"Synthetic AI test: ")+result.answer);
    }catch(e){if(!controller.signal.aborted)say(id,"Synthetic AI test failed: "+e.message);}
    finally{if(requests.current.get(id)===controller)requests.current.delete(id);if(!controller.signal.aborted)patch(id,{pending:false});}
  }
  const today=indiaDateKey();
  const recentToday=rows=>(rows||[]).some(row=>{const date=new Date(row.createdAt||"");return row.status!=="VOID"&&Number.isFinite(date.getTime())&&indiaDateKey(date)===today;});
  const promptReady=home&&!thread.pending&&!thread.draft.trim()&&!listening&&!voiceSession&&!liveBilling&&voiceMode==="off"&&recoveryReady;
  const prompts=promptReady?suggestedPrompts({activity,threads,activeId,recovery:recoverySnapshot(threads,activeId),liveBills,cartPending:counterHasWork,catalogueKnown:!loadingData&&!dataError,productCount:products.filter(p=>p.active).length,lowCount:products.filter(p=>p.active&&Object.hasOwn(inventory,p.id)&&getStock(p.id)<=p.minimumStock).length,recentSale:!loadingData&&!dataError&&recentToday(sales),recentPurchase:!loadingData&&!dataError&&recentToday(purchases)}):[];
  function chooseSuggestion(item){if(!active||!promptReady)return;if(item.threadId){const target=threadsRef.current.find(t=>t.id===item.threadId);if(!target)return;select(target.id);patch(target.id,{view:item.view});return;}submit(item.prompt,thread.id);}
  const showConcierge=conciergeVisible({enabled:CONCIERGE_PREVIEW&&conciergeEnabled,file:conciergeFile,assetAvailable:CONCIERGE_PREVIEW,active,emptyHome,listening,voiceSession,voiceMode,liveBilling,pending:thread.pending,counterHasWork});
  const backdrop=visibleHomeBackground({active,emptyHome,background:homeBackground,listening,voiceSession,liveBilling,voiceMode,pending:thread.pending,counterHasWork,showConcierge});
  return <div className={"saksh-workspace"+(sidebarOpen?"":" saksh-sidebar-collapsed")+(home?" saksh-chat-only":" saksh-task-open")}>
    <aside className="saksh-conversations no-print" aria-label="Conversations">
      <div className="saksh-brand"><h1>LUNA</h1><button type="button" className="saksh-icon" title="Collapse sidebar" aria-label="Collapse sidebar" onClick={()=>setSidebarOpen(false)}><PanelLeftClose size={18}/></button></div>
      <button type="button" className="saksh-new-chat" onClick={()=>newConversation(false)} disabled={threads.length>=MAX_THREADS}><SquarePen size={17}/><span>+ New conversation</span></button>
      {(thread.context?.length>0||thread.reportTopic)&&<button type="button" className="saksh-new-chat" disabled={threads.length>=MAX_THREADS||thread.pending} onClick={()=>newConversation(true)} title="Copy safe topic context only; no cart or executable drafts"><Plus size={16}/><span>Continue with context</span></button>}
      <div className="saksh-thread-list">{threads.map(t=><button key={t.id} type="button" className={"saksh-thread"+(t.id===thread.id?" selected":"")} aria-pressed={t.id===thread.id} onClick={()=>select(t.id)}><span>{t.title}</span>{t.pending&&<span className="saksh-working-dot" aria-label="Working"/>}</button>)}</div>
    </aside>
    <main className="saksh-main">
      {backdrop==="ink"&&<SakshInkBackground/>}
      <div className="saksh-toolbar no-print">
        {!sidebarOpen&&<button type="button" className="saksh-icon" title="Expand sidebar" aria-label="Expand sidebar" onClick={()=>setSidebarOpen(true)}><PanelLeftOpen size={18}/></button>}
        {!sidebarOpen&&home?<h1 className="saksh-toolbar-title">LUNA</h1>:<span className="saksh-toolbar-title">{home?"":WORKSPACES[thread.view]||"Workspace"}</span>}
        <div className="saksh-toolbar-right" ref={menuRef}>
          {counterHasWork&&thread.view!=="billing"&&<button className="saksh-resume" type="button" onClick={()=>openWorkspace("billing")}>Resume bill</button>}
          {!home&&<button className="saksh-icon" type="button" title="Return to chat" aria-label="Return to chat" onClick={()=>openWorkspace("home")}><X size={18}/></button>}
          <button className="saksh-icon" type="button" title="Workspaces" aria-label="Workspaces" aria-expanded={menu==="workspaces"} onClick={()=>{setMenu(menu==="workspaces"?null:"workspaces");setMenuSearch("");}}><LayoutGrid size={19}/></button>
          <button className="saksh-icon" type="button" title="Settings" aria-label="Luna settings" aria-expanded={menu==="settings"} onClick={()=>setMenu(menu==="settings"?null:"settings")}><Settings2 size={19}/></button>
          {menu==="workspaces"&&<div className="saksh-popover saksh-workspace-menu" aria-label="Shop workspaces">
            <div className="saksh-menu-search"><Search size={16}/><input autoFocus aria-label="Search workspaces" value={menuSearch} onChange={e=>setMenuSearch(e.target.value)} placeholder="Find a workspace"/></div>
            <div className="saksh-menu-items">{Object.entries(WORKSPACES).filter(([key,label])=>(key+" "+label).toLowerCase().includes(menuSearch.toLowerCase())).map(([key,label])=><button key={key} type="button" className={thread.view===key?"current":""} onClick={()=>openWorkspace(key)}>{label}</button>)}</div>
          </div>}
          {menu==="settings"&&<div className="saksh-popover saksh-settings" aria-label="Luna settings panel">
            <h3>Settings</h3><small role="status">{connection}</small>
            {CONCIERGE_PREVIEW&&<details><summary>Wine Concierge (experimental)</summary><label className="saksh-check"><input type="checkbox" checked={conciergeEnabled} onChange={e=>toggleConcierge(e.target.checked)}/> Show Wine Concierge on home page</label><p>Luna loads automatically on the idle home screen and stops during billing and voice work.</p><label>Optional local model override<input type="file" aria-label="Local concierge model" accept=".glb" onChange={e=>{const f=e.target.files?.[0];if(f){setConciergeFile(f);toggleConcierge(true);}}}/></label>{conciergeFile&&<button type="button" className="secondary-button" onClick={()=>setConciergeFile(null)}>Use built-in character</button>}</details>}
            <label className="luna-background-picker">Home background<select aria-label="Home background" value={homeBackground} onChange={e=>changeHomeBackground(e.target.value)}><option value="ink">Animated ink (classic)</option><option value="none">Plain background</option></select></label>
            <label className="saksh-check"><input type="checkbox" checked={smartSpelling} onChange={e=>{setSmartSpelling(e.target.checked);try{localStorage.setItem("saksh-smart-spelling",e.target.checked?"on":"off");}catch{}}}/> Smart spelling correction (read-only commands)</label>
            <details><summary>Billing short names</summary>
              <p>Save the product you mean by a short name, such as Tuborg. Saved for this shop, available to authorized Luna administrators on other devices after opening Luna or refreshing short names.</p>
              <label>Short name<input aria-label="Billing short name" maxLength={80} value={aliasText} onChange={e=>setAliasText(e.target.value)}/></label>
              <label>Default product<select aria-label="Short name default product" value={aliasProduct} onChange={e=>setAliasProduct(e.target.value)}><option value="">Choose product</option>{products.filter(p=>p.active).map(p=><option key={p.id} value={p.id}>{p.name} · {p.sizeMl} ml · ₹{p.price}</option>)}</select></label>
              <button type="button" className="secondary-button" disabled={!aliasReady||aliasBusy||!aliasText.trim()||!aliasProduct||liveBilling||liveSpeechBusy.current||loadingData||Boolean(dataError)} onClick={async()=>{if(await rememberBillingName(aliasText,products.find(p=>p.id===aliasProduct))){setAliasText("");setAliasProduct("");}}}>Save short name</button>
              <button type="button" className="secondary-button" disabled={aliasBusy||liveBilling||liveSpeechBusy.current} onClick={syncAliases}>Refresh shared short names</button>
              {localAliases.filter(a=>!billingAliases.some(b=>b.name===a.name)).map(a=><div key={"legacy-"+a.name}><small>Old device-only name: {a.name}</small> <button type="button" className="secondary-button" disabled={!aliasReady||aliasBusy||liveBilling||liveSpeechBusy.current||loadingData||Boolean(dataError)||!products.some(p=>p.id===a.productId&&p.active)} onClick={()=>void rememberBillingName(a.name,products.find(p=>p.id===a.productId))}>Share with shop</button></div>)}
              {billingAliases.map(a=><div key={a.name}><small>{a.name} → {products.find(p=>p.id===a.productId&&p.active)?.name||"Unavailable product"}</small> <button type="button" className="secondary-button" disabled={!aliasReady||aliasBusy||liveBilling||liveSpeechBusy.current} aria-label={"Remove short name "+a.name} onClick={()=>void removeBillingName(a)}>Remove</button></div>)}
              {aliasNotice&&<small role="status">{aliasNotice}</small>}
            </details>
            <label>Voice language<select aria-label="Voice language" value={language} disabled={packInstalling||liveBilling||voiceSession||listening||voiceMode==="checking"} onChange={e=>{setLanguage(e.target.value);setPackStatus("");}}>{Object.entries(LANGS).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
            <label className="saksh-check"><input type="checkbox" disabled={liveBilling} checked={speechEnabled} onChange={e=>{setSpeechEnabled(e.target.checked);if(!e.target.checked)interruptSpeech();}}/> Spoken replies</label>
            <button type="button" className="secondary-button" disabled={packInstalling||liveBilling||listening||voiceMode==="checking"} onClick={installLocalPack}>{packInstalling?"Installing language pack…":"Install local language pack"}</button>{packStatus&&<small role="status">{packStatus}</small>}
            <button type="button" className="secondary-button" disabled={!(supported||onlineHearing)} onClick={()=>{setMenu(null);beginLiveBilling(true);}}>{voiceMode!=="off"?"Stop microphone":"Enable Hey Luna (optional local wake word)"}</button>
            <label className="saksh-check"><input type="checkbox" checked={onlineHearing} disabled={liveBilling||voiceSession||voiceMode!=="off"} onChange={e=>changeOnlineHearing(e.target.checked)}/> Online hearing for billing (works in Edge; sends speech to Groq)</label>
            <label className="saksh-check"><input type="checkbox" checked={bargeEnabled} disabled={!supported} onChange={e=>{setBargeEnabled(e.target.checked);if(!e.target.checked){stopBarge();setBargeStatus("");}}}/> Interrupt with Hey Luna, stop (local preview)</label>
            <label className="saksh-check"><input type="checkbox" checked={bareStop} disabled={!bargeEnabled} onChange={e=>setBareStop(e.target.checked)}/> Also interrupt with just “stop” (headphones recommended)</label>
            <label className="saksh-check"><input type="checkbox" checked={enhancedMic} disabled={voiceSession||voiceMode!=="off"} onChange={e=>setEnhancedMic(e.target.checked)}/> Enhanced microphone (experimental echo/noise suppression)</label>
            <label className="saksh-check"><input type="checkbox" checked={requireCounterWake} disabled={voiceSession||voiceMode!=="off"} onChange={e=>setRequireCounterWake(e.target.checked)}/> Noisy counter: require Hey Luna before each spoken command</label>
            <small>Optional wake-prefix filtering; not speaker identification. Continuous listening remains the default.</small>
            <details><summary>Microphone diagnostics</summary>
              <button type="button" className="secondary-button" onClick={refreshMicrophones}>Refresh microphone list</button>
              <label>Microphone device<select aria-label="Microphone device" value={micDevice} disabled={!enhancedMic||voiceMode!=="off"||voiceSession} onChange={e=>setMicDevice(e.target.value)}><option value="">System default</option>{micDevices.filter(d=>d.deviceId&&d.deviceId!=="default").map((d,i)=><option key={d.deviceId} value={d.deviceId}>{d.label||"Microphone "+(i+1)}</option>)}</select></label>
              {micNotice&&<small role="status">{micNotice}</small>}
              <div aria-label="Microphone health"><small>{micHealth?micHealth.label+" · "+micHealth.state:"Microphone inactive"}</small>
              {micHealth&&<small>{["noise","gain","echo"].map(key=>({noise:"Noise suppression",gain:"Gain control",echo:"Echo cancellation"})[key]+": "+(micHealth[key]===null?"not reported":micHealth[key]?"enabled":"disabled")).join(" · ")}</small>}
              {micLevel!==null&&<label>Relative input level <meter aria-label="Microphone input level" min={0} max={100} value={micLevel}/></label>}</div>
              <small>Device selection and stream reuse require enhanced microphone mode. Local level meter stores no audio.</small>
              <small aria-label="Catalogue speech hints">{speechHints?.status==="ready"?speechHints.count+" catalogue speech hints active":speechHints?.status?"Catalogue hints "+speechHints.status+"; normal local recognition remains available":"Catalogue hints checked when listening starts"}</small>
            </details>
            <label className="saksh-check"><input type="checkbox" checked={autoReplyLanguage} onChange={e=>setAutoReplyLanguage(e.target.checked)}/> Match spoken reply to detected text language</label>
            <label className="saksh-check"><input type="checkbox" checked={handsFreeHelp} onChange={e=>setHandsFreeHelp(e.target.checked)}/> Hands-free app help (uses configured AI quota)</label>
            <button type="button" className="secondary-button" disabled={!supported} onClick={beginVoiceSession}>{voiceSession?"End voice conversation":"Start optional spoken conversation (5 min)"}</button>
            <label className="saksh-check"><input type="checkbox" checked={retainHistory} onChange={e=>toggleHistory(e.target.checked)}/> Remember on this device (7 days)</label>
            <button type="button" className="secondary-button" onClick={()=>{if(window.confirm("Delete saved device history and stop saving? Current conversation messages stay open.")){setRetainHistory(false);clearHistory(window.localStorage,archiveKey);setHistoryNotice("Saved device history removed.");}}}>Clear saved history</button>
            {historyNotice&&<small role="status">{historyNotice}</small>}
            <button type="button" className="secondary-button" disabled={thread.pending||!profile?.shop_id} onClick={()=>{setMenu(null);void smoke(thread.id);}}>Test AI (synthetic)</button>
            <button type="button" className="secondary-button" disabled={thread.pending||!profile?.shop_id} onClick={()=>{setMenu(null);void smoke(thread.id,"openrouter");}}>Test OpenRouter (free)</button><small>One synthetic free-only request. No shop records or conversation history are sent to the model.</small>
            <details><summary>Commands and privacy</summary><p>All conversations share one counter cart. Each chat has its own ID and limited prior AI context. New conversations start fresh; Continue with context copies only safe context from the current chat. The session ID is separate from your login credential. If history is enabled, the conversation ID and safe context are retained on this device. Local financial results are not sent as AI history. Exact read-only commands can run hands-free during a local voice session. Optional hands-free app help uses configured AI quota and static documentation only. Other voice commands require review. Optional spoken interruption monitors the microphone locally while audio plays; speaker echo can cause recognition errors. Standby is on-device; push-to-talk may use the browser cloud service. Ordinary submitted requests use local handling first, then configured AI if needed. Read-only results may open views; transaction drafts require review. Use “AI bill: 2 bottles of exact product name” for a billing draft. For streaming spoken app guidance try “AI help: how to receive stock”. For general non-shop conversation try “AI chat: explain barcodes”. General chat sends your submitted text to a configured provider; never include shop records or sensitive details. Automatic reply language is a text-based hint; recognition still uses the selected language pack. Enhanced microphone requests browser audio processing and may be unsupported. Only matching static help documentation goes to the provider; no shop records or raw help question. Other submitted AI text goes to a configured provider; omit customer, payroll, credential and payment details. Local examples: “prepare bill: 2 x Product A”, “show inventory”, “expense: Rent | 1000 | CASH | December rent”.</p></details>
          </div>}
        </div>
      </div>
      <section className={"saksh-console no-print"+(emptyHome?" saksh-empty":"")+(showConcierge?" saksh-concierge-home":"")} aria-label="Luna conversation">
        {showConcierge&&<Suspense fallback={null}><ConciergePreview file={conciergeFile} autoLoad={!conciergeFile}/></Suspense>}
        {emptyHome&&<h2 className="saksh-welcome">Welcome, {String(profile?.shop_name||access?.shop_name||"").trim()||"your shop"}</h2>}
        <div ref={logRef} className="saksh-log" role="log" aria-live="polite">
          {thread.turns.length?thread.turns.map(t=><article className={"saksh-turn "+(t.role==="You"?"saksh-user":"saksh-assistant")} key={t.id}>
            <div className="saksh-turn-label">{t.role==="Saksh"?"Luna":t.role}{t.kind==="correction"?" · Corrected reply":t.kind==="archived"?" · Saved transcript":""}</div>
            {t.role==="Saksh"?<button disabled={t.streamState==="streaming"} type="button" className="saksh-reply-edit" aria-label="Edit Luna reply" onClick={()=>patch(thread.id,{edit:{id:t.id,text:t.message}})}>{t.message||"Waiting for reply…"}<small>{t.streamState==="streaming"?"Receiving live reply…":"✎ Click to correct"}</small></button>:<div className="saksh-turn-text">{t.message}</div>}
            {t.kind==="workspaceInput"&&<SakshWorkspaceInputPreview workspace={t.workspace}/>}
            {t.kind==="voiceHelp"&&<div className="saksh-controls"><small>{({streaming:t.general?"Streaming general chat":"Streaming app guidance",complete:t.general?"General chat complete":"App guidance complete",failed:"Incomplete reply · verify before use",cancelled:"Reply stopped"})[t.streamState]}{t.provider?" · "+t.provider:""}</small>{(Number.isFinite(t.firstTextMs)||Number.isFinite(t.firstSpeechMs))&&<small>First text: {Number.isFinite(t.firstTextMs)?(t.firstTextMs/1000).toFixed(2)+"s":"—"} · First spoken phrase: {Number.isFinite(t.firstSpeechMs)?(t.firstSpeechMs/1000).toFixed(2)+"s":"not measured"}{Number.isFinite(t.streamTotalMs)?" · Text complete: "+(t.streamTotalMs/1000).toFixed(2)+"s":""}</small>}{t.streamState==="streaming"&&<button type="button" className="secondary-button" onClick={()=>cancelVoiceReply(thread.id)}>Stop reply</button>}</div>}
            {t.kind==="billDraft"&&<div className="saksh-controls">
              <small>{({ready:"Draft · catalogue validation on apply",applying:"Checking cart…",applied:"Added to cart",superseded:"Replaced by correction",needs_review:"Interrupted · review the existing cart before creating another draft"})[t.draftStatus]}</small>
              {t.draftStatus==="ready"&&<button type="button" className="primary-button" disabled={Boolean(cartPending.current)||Boolean(thread.edit)} onClick={()=>applyDraft(thread.id,t)}>Review & add to cart</button>}
            </div>}
            {t.kind==="lossDraft"&&<div className="saksh-controls">
              <small>{({ready:"Stock reduction draft · review required",applying:"Submitting…",applied:"Recorded",superseded:"Replaced",needs_review:"Check audit before retrying"})[t.draftStatus]}</small>
              {t.draftStatus==="ready"&&<button type="button" className="primary-button" disabled={Boolean(lossPending.current)||Boolean(thread.edit)||loadingData||Boolean(dataError)||stockSyncStatus!=="LIVE"} onClick={()=>applyLoss(thread.id,t)}>Review & record stock loss</button>}
            </div>}
            {["purchaseDraft","telegramDraft"].includes(t.kind)&&<div className="saksh-controls">
              <small>{t.draftStatus==="superseded"?"Replaced by correction":t.kind==="purchaseDraft"?"Case quantities · not ordered":"Message draft · not sent"}</small>
              {t.draftStatus==="ready"&&<button type="button" className="primary-button" disabled={Boolean(thread.edit)} onClick={()=>reviewTransfer(thread.id,t)}>{t.kind==="purchaseDraft"?"Review in purchase planner":"Review message and recipients"}</button>}
            </div>}
            {t.kind==="financeDraft"&&<div className="saksh-controls">
              <small>{t.draftStatus==="superseded"?"Replaced by correction":"Financial draft · nothing recorded"}</small>
              {t.draftStatus==="ready"&&<button type="button" className="primary-button" disabled={Boolean(thread.edit)} onClick={()=>reviewTransfer(thread.id,t)}>Review in {t.finance.kind==="expense"?"expenses":"payroll"}</button>}
            </div>}
            {t.kind==="intentDraft"&&<div className="saksh-controls">
              <small>{t.draftStatus==="ready"?"AI suggested command · review first":t.draftStatus==="superseded"?"Replaced":"Submitted to local command engine"}{t.provider?" · "+t.provider:""}</small>
              {t.draftStatus==="ready"&&<button type="button" className="primary-button" disabled={Boolean(thread.edit)} onClick={()=>useIntent(thread.id,t)}>Use reviewed command</button>}
            </div>}
            {thread.edit?.id===t.id&&<form className="saksh-edit" onSubmit={e=>{e.preventDefault();correctReply(thread.id,thread.edit);}}>
              <label>Correct Luna’s reply<textarea value={thread.edit.text} maxLength={4000} rows={4} onChange={e=>patch(thread.id,{edit:{id:t.id,text:e.target.value}})}/></label>
              <div className="saksh-controls"><button type="submit" className="primary-button" disabled={!thread.edit.text.trim()||thread.edit.text.trim()===t.message}>OK · Send as my reply</button><button type="button" className="secondary-button" onClick={()=>patch(thread.id,{edit:null})}>Cancel</button></div>
            </form>}
          </article>):null}
          {thread.pending&&<div><p role="status">Luna is working on this conversation. You can switch to another or correct your request.</p><button type="button" className="secondary-button" onClick={()=>{if(cancelPendingRequest(thread.id))setVoiceNotice("Previous request cancelled.");}}>Cancel active request</button></div>}
        </div>
        <form data-purchase-recovery-ready={recoveryReady?"yes":"no"} className="saksh-input" onSubmit={e=>{e.preventDefault();submit(thread.draft,thread.id);}}>
          <input ref={composerRef} value={thread.draft} onChange={e=>patch(thread.id,{draft:e.target.value})} maxLength={500} aria-label="Luna command" placeholder="Ask Luna anything"/>
          <div className="saksh-composer-actions">
            <SakshUsage usage={groqQuota} context={thread.context}/>
            <button type="button" className="saksh-icon" title={liveBilling||listening||voiceMode==="checking"?"Stop listening":"Speak"} aria-label={liveBilling||listening||voiceMode==="checking"?"Stop listening":"Speak"} disabled={!(supported||onlineHearing)||packInstalling} onClick={()=>beginLiveBilling(false)}>{liveBilling||listening||voiceMode==="checking"?<MicOff size={20}/>:<Mic size={20}/>}</button>
            <button type="submit" className="saksh-send" aria-label="Send" title="Send" disabled={!thread.draft.trim()}><ArrowUp size={20}/></button>
          </div>
        </form>
        {prompts.length>0&&<div className="saksh-suggestions" aria-label="Suggested prompts">
          {prompts.map(item=><button key={item.id} type="button" onClick={()=>chooseSuggestion(item)}><span>{item.label}</span><ArrowUp size={12} aria-hidden="true"/></button>)}
        </div>}
        {!emptyHome&&<small className="saksh-privacy-note">Unrecognized requests use AI. Avoid sensitive details.</small>}
        {(voiceMode!=="off"||voiceSession)&&<div className="saksh-voice-status">
          <span role="status">{following&&voiceMode==="liveBilling"?"Microphone on · following the conversation":({off:"Paused for review or reply",checking:"Checking local language support…",standby:"Waiting for Hey Luna",awake:"Listening for command",push:"Listening",liveBilling:"Listening · live corrections enabled"})[voiceMode]}</span>
          {liveBilling&&<label>Voice language <select aria-label="Live voice language" value={language} disabled={voiceMode==="checking"||Boolean(interim)||liveSpeechBusy.current} onChange={e=>switchLiveLanguage(e.target.value)}>{Object.entries(LANGS).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>}
          {liveBilling&&requireCounterWake&&<small>Hey Luna required for each command</small>}
          {voiceSession&&<button type="button" className="saksh-icon" onClick={()=>cancelVoiceReply()} title="Interrupt spoken reply" aria-label="Interrupt spoken reply">Ⅱ</button>}
          <button type="button" className="saksh-icon" onClick={()=>stopVoice()} title="Stop microphone" aria-label="Stop microphone"><MicOff size={17}/></button>
        </div>}
        {voiceNotice&&<small role="status">{voiceNotice} <button type="button" className="saksh-icon" aria-label="Dismiss voice notice" onClick={()=>setVoiceNotice("")}><X size={14}/></button></small>}
        {packRecovery&&!liveBilling&&<div className="saksh-controls" aria-label="Microphone setup">
          {!packRecovery.unsupported&&<button type="button" className="secondary-button" disabled={packInstalling} onClick={()=>beginLiveBilling(false,packRecovery.language)}>Retry microphone setup</button>}
          {!packRecovery.unsupported&&packRecovery.language!=="en-US"&&<button type="button" className="secondary-button" disabled={packInstalling} onClick={()=>beginLiveBilling(false,"en-US")}>Try English (US)</button>}
          {!onlineHearing&&<button type="button" className="secondary-button" onClick={()=>{if(changeOnlineHearing(true))beginLiveBilling(false,null,{online:true});}}>Use online hearing</button>}
          <button type="button" className="secondary-button" onClick={()=>{setPackRecovery(null);setVoiceNotice("");}}>Use text instead</button>
        </div>}
        {voiceSession&&bargeEnabled&&bargeStatus&&<small role="status">{bargeStatus}</small>}
        {thread.view==="billing"&&!liveBilling&&voiceMode==="off"&&!voiceSession&&<div className="saksh-controls"><button type="button" className="secondary-button" disabled={!(supported||onlineHearing)||packInstalling} onClick={()=>beginLiveBilling(false,null,{counter:true})}>Follow conversation</button><small>Microphone stays on and drafts the bill from what is said at the counter.</small></div>}
        {thread.view==="billing"&&following&&<div className="saksh-edit" aria-label="Counter conversation">
          <strong>Heard at the counter</strong>
          {heard.length?heard.map(h=><div key={h.id}><small>“{h.text}”{h.done?" → "+h.done:h.asked?" → check below":" · ignored"}</small></div>):<small>Orders appear in the draft as people speak. Other talk is ignored.</small>}
          {counterHasWork&&<small>The cart still has items. Finish that sale before the next customer.</small>}
        </div>}
        {thread.view==="billing"&&asks.length>0&&<div className="saksh-edit" aria-label="Orders to check"><strong>Did the customer ask for this?</strong>
          {asks.map(a=><div key={a.id} className="saksh-controls"><button type="button" className="secondary-button" onClick={()=>answerAsk(thread.id,a,true)}>{a.label}</button><button type="button" className="secondary-button" aria-label={"No, ignore: "+a.label} onClick={()=>answerAsk(thread.id,a,false)}>No</button></div>)}
        </div>}
        {interim&&<div aria-live="off" className="saksh-turn">Live transcript: {interim}</div>}
        {interim&&livePreview?.id===thread.id&&<div className="saksh-edit" aria-label="Provisional billing preview" aria-live="off">
          <strong>Listening preview — not yet confirmed</strong>
          {livePreview.rows.map((row,i)=><div key={i}>{row.quantity} × {row.name||row.query}{row.ambiguous?" · multiple matches":!row.name?" · unverified":""}</div>)}
          <small>Preview changes as you speak. Wait for final transcription before adding to cart.</small>
        </div>}
        {voiceLatency?.id===thread.id&&<small aria-label="Local voice timing" className="muted-text">{voiceLatency.processingMs!=null?"Local event processing: "+voiceLatency.processingMs+" ms":""}{voiceLatency.firstTranscriptMs!=null?" · Speech start to first transcript: "+voiceLatency.firstTranscriptMs+" ms":""}{voiceLatency.finalWaitMs!=null?" · Speech end to final transcript: "+voiceLatency.finalWaitMs+" ms":""}{voiceLatency.restartMs!=null?" · Microphone restart: "+voiceLatency.restartMs+" ms":""}</small>}
        {thread.view==="billing"&&(Boolean(liveBill?.rows.length)||liveBill?.status==="clarify"||Boolean(liveBill?.undoHistory?.length))&&<div className="saksh-edit" aria-label="Live billing draft">
          <strong>Live billing draft</strong>
          <small role="status">{liveBill?.notice||"Listening for a bill instruction."}</small>{liveBill?.recovered&&<button type="button" className="secondary-button" disabled={Boolean(interim)||liveSpeechBusy.current} onClick={()=>{const d=liveBillsRef.current[thread.id];if(d?.recovered)saveLiveBill(thread.id,{...d,recovered:false,revision:d.revision+1,notice:"Recovered bill checked. Review current catalogue before adding to cart."});}}>I checked the recovered bill and previous sales</button>}
          {liveBill?.speechReview&&<div className="saksh-controls" aria-label="Uncertain voice instruction">
            {liveBill.speechReview.choices.map(choice=><button key={choice.command} type="button" className="secondary-button" disabled={Boolean(interim)||liveSpeechBusy.current||Boolean(cartPending.current)||thread.pending||loadingData||Boolean(dataError)} onClick={()=>{
              const state=liveBillsRef.current[thread.id];
              if(!visibleRef.current||activeRef.current!==thread.id||document.hidden||liveSpeechBusy.current||cartPending.current||requests.current.has(thread.id)||state?.revision!==liveBill.revision||!state.speechReview?.choices.some(c=>c.command===choice.command))return;
              if(isLiveBillUndo(choice.command)){applyBillingUndo(thread.id,state.revision);return;}
              const next=reviseLiveBill(state,choice.command,products,billingAliases);
              saveLiveBill(thread.id,next,{trackEdit:!isLiveBillCancel(choice.command)});
            }}>Use: {choice.text}</button>)}
            {!liveBill.rows.length&&<button type="button" className="secondary-button" disabled={Boolean(interim)||liveSpeechBusy.current} onClick={()=>{const state=liveBillsRef.current[thread.id];if(state?.revision===liveBill.revision&&!liveSpeechBusy.current)saveLiveBill(thread.id,{...emptyLiveBill(),revision:state.revision+1});}}>Ignore instruction</button>}
          </div>}
          {liveBill?.status==="clarify"&&Boolean(liveBill.rows.length)&&<div className="saksh-controls">
            <small>Repeat the correction, or keep the previous products and quantities to edit them manually.</small>
            <button type="button" className="secondary-button" disabled={Boolean(interim)||liveSpeechBusy.current||Boolean(cartPending.current)||thread.pending} onClick={()=>{
              if(!visibleRef.current||activeRef.current!==thread.id||document.hidden||liveSpeechBusy.current||cartPending.current||requests.current.has(thread.id))return;
              const next=keepPreviousLiveBill(liveBillsRef.current[thread.id],liveBill.revision);
              if(next)saveLiveBill(thread.id,next);
            }}>Keep previous draft</button>
          </div>}
          {billingRows.map(({row,matched,matches,suggestedOptions,otherOptions},i)=>{const aliasRow=thread.id+":"+liveBill.revision+":"+i;return <div key={i}>
            <div>{row.quantity} × {matched?.name||row.query}</div>{matched&&<small>{matched.sizeMl>1?matched.sizeMl+" ml · ":""}₹{Number(matched.price).toFixed(2)} each · Stock {getStock(matched.id)}</small>}<label className="saksh-bill-quantity">Quantity <input aria-label={"Bill row "+(i+1)+" quantity"} type="number" min={1} max={100} step={1} value={row.quantity} disabled={liveBill.status!=="ready"||Boolean(interim)||liveSpeechBusy.current} onChange={e=>{if(liveSpeechBusy.current)return;const next=editLiveBillQuantity(liveBillsRef.current[thread.id],i,e.target.value,liveBill.revision);if(next)saveLiveBill(thread.id,next,{trackEdit:true});}}/></label>
            <button type="button" className="secondary-button" aria-label={"Remove bill row "+(i+1)} disabled={liveBill.status!=="ready"||Boolean(interim)||liveSpeechBusy.current||Boolean(cartPending.current)||thread.pending} onClick={()=>{if(!visibleRef.current||activeRef.current!==thread.id||document.hidden||liveSpeechBusy.current||cartPending.current||requests.current.has(thread.id))return;const next=removeLiveBillRow(liveBillsRef.current[thread.id],i,liveBill.revision);if(next)saveLiveBill(thread.id,next,{trackEdit:true});}}>Remove</button>
            {liveBill.status==="ready"&&matches.length!==1&&<label>Choose exact catalogue product
              <select aria-label={"Choose catalogue product for row "+(i+1)} value="" disabled={Boolean(interim)||loadingData||Boolean(dataError)} onChange={e=>{
                if(liveSpeechBusy.current)return;
                const next=chooseLiveBillProduct(liveBillsRef.current[thread.id],i,e.target.value,products,liveBill.revision);
                if(next){
                  if(rememberAliasRow===aliasRow){const selected=matchingLiveProducts(e.target.value,products);if(selected.length===1)void rememberBillingName(row.query,selected[0]).then(ok=>{if(!ok)setVoiceNotice("Product selected; shared short name was not saved.");});}
                  setRememberAliasRow("");saveLiveBill(thread.id,next,{trackEdit:true});
                }
              }}>
                <option value="">Select product for {row.query}</option>
                {suggestedOptions.length>0&&<optgroup label="Possible pronunciation matches — verify">{suggestedOptions}</optgroup>}
                {otherOptions}
              </select>
              <span className="saksh-check"><input type="checkbox" aria-label={"Remember short name for row "+(i+1)} checked={rememberAliasRow===aliasRow} disabled={!aliasReady||aliasBusy||Boolean(interim)||liveSpeechBusy.current||loadingData||Boolean(dataError)} onChange={e=>setRememberAliasRow(e.target.checked?aliasRow:"")}/> Remember “{row.query}” for future bills in this shop</span>
            </label>}
          </div>})}
          {billingSummary&&<div aria-label="Live bill total" aria-live="polite">
            <strong>{billingSummary.totalPaise===null?"Verified subtotal":"Draft total"}: ₹{((billingSummary.totalPaise??billingSummary.subtotalPaise)/100).toFixed(2)}</strong>
            <small> · {billingSummary.units} units{billingSummary.unresolved?" · "+billingSummary.unresolved+" unresolved rows":""}{billingSummary.invalidPrice?" · "+billingSummary.invalidPrice+" invalid prices":""}</small>
            {(billingSummary.shortStock>0||billingSummary.unknownStock>0)&&<small role="status">{billingSummary.shortStock?billingSummary.shortStock+" product(s) exceed stock. ":""}{billingSummary.unknownStock?billingSummary.unknownStock+" product(s) have unknown stock.":""}</small>}
            <small>Stock snapshot; existing cart and final POS validation still apply.</small>
          </div>}
          <div className="saksh-controls">
            {Boolean(liveBill?.undoHistory?.length)&&<button type="button" className="secondary-button" disabled={Boolean(interim)||liveSpeechBusy.current||Boolean(cartPending.current)||thread.pending} onClick={()=>applyBillingUndo(thread.id,liveBill.revision)}>Undo last edit</button>}
            {Boolean(liveBill?.rows.length)&&<SakshWorkspaceSend status={currentWorkspaceInput(thread,"billing",liveBill)} disabled={Boolean(interim)||liveSpeechBusy.current||lastWorkspaceInput(thread,"billing","billing")?.revision===liveBill.revision} onSend={()=>sendWorkspace(thread.id,"billing","billing",liveBill.revision)}/>}
            <button type="button" className="primary-button" disabled={liveBill?.status!=="ready"||liveBill?.recovered||!liveBill?.rows.length||billingRows.some(row=>row.matches.length!==1)||Boolean(interim)||Boolean(cartPending.current)||thread.pending||loadingData||Boolean(dataError)} onClick={()=>reviewLiveBill(thread.id,liveBill.revision)}>Add to cart</button>
            <button type="button" className="secondary-button" onClick={()=>{setAsks([]);if(!following)stopVoice();saveLiveBill(thread.id,{...emptyLiveBill(),revision:(liveBillsRef.current[thread.id]?.revision||0)+1});}}>Discard draft</button>
          </div>
          <small>Correct quantities while listening. Add to cart once ready; checkout stays manual. Choose an exact catalogue product if speech does not match.</small>
        </div>}
        {typeof thread.voiceDraft==="string"&&<div className="saksh-edit">
          <label>Review voice transcript<textarea rows={2} value={thread.voiceDraft} maxLength={500} onChange={e=>patch(thread.id,{voiceDraft:e.target.value})}/></label>
          <div className="saksh-controls"><button type="button" className="primary-button" disabled={!thread.voiceDraft.trim()} onClick={()=>{const text=thread.voiceDraft;patch(thread.id,{voiceDraft:null});submit(text,thread.id);}}>Send voice command</button><button type="button" className="secondary-button" onClick={()=>patch(thread.id,{voiceDraft:null})}>Discard</button></div>
        </div>}
      </section>
      <div className="saksh-operation-area" hidden={home}>
    {active&&<div hidden={thread.view!=="billing"}><POS sakshCommand={command} onSakshResult={onCounterResult} onSakshCounterState={counterStateHandler} sakshScannerEnabled={["home","billing","dashboard"].includes(thread.view)} sakshCameraEnabled={thread.view==="billing"}/></div>}
    {active&&thread.view==="billing"&&<section className="panel no-print">
      <button type="button" className="secondary-button" onClick={()=>setVisionOpen(v=>!v)}>{visionOpen?"Close local camera suggestions":"Open camera product suggestions"}</button>
      {visionOpen&&<Suspense fallback={<p>Loading camera suggestion panel…</p>}><LocalCounterVision key={thread.id} shopId={profile.shop_id} products={products} onDraft={rows=>draftReply(thread.id,rows)}/></Suspense>}
    </section>}
    {active&&thread.view==="dashboard"&&<OwnerCenter/>}
    {active&&thread.view==="inventory"&&<section className="panel">
      <h2>Current stock</h2><p>Shop inventory snapshot · {stockSyncStatus}. Scans look up stock, not bills.</p>
      <input value={thread.stockFilter||""} onChange={e=>patch(thread.id,{stockFilter:e.target.value,lowOnly:false})} placeholder="Filter by product or barcode" aria-label="Inventory search"/>
      {loadingData||dataError?<p role="status">Inventory loading or unavailable. Do not rely on unverified stock.</p>:<div className="data-table-wrapper"><table className="data-table"><thead><tr><th>Product</th><th>Barcode</th><th>Stock</th><th>Minimum</th></tr></thead><tbody>{products.filter(p=>p.active&&(!thread.lowOnly||getStock(p.id)<=p.minimumStock)&&[p.name,p.barcode,p.sku].some(v=>String(v||"").toLowerCase().includes(String(thread.stockFilter||"").toLowerCase()))).slice(0,100).map(p=><tr key={p.id}><td>{p.name}</td><td>{p.barcode||"—"}</td><td>{Object.hasOwn(inventory,p.id)?getStock(p.id):"Unverified"}</td><td>{p.minimumStock}</td></tr>)}</tbody></table><small>Showing up to 100 matching products. Filter to find more.</small></div>}
      <p>For stock loss, type “broken: 2 x exact product name”. Supplier arrivals must use Receive Stock in the normal app.</p>
    </section>}
    {active&&recoveryNotice&&["purchaseSheet","purchaseReview","productSheet","countSheet","payrollSheet","orderSheet","billing","expenses"].includes(thread.view)&&<small role="status" className="saksh-privacy-note">{recoveryNotice}</small>}
    {active&&Object.hasOwn(extraKinds,thread.view)&&thread[thread.view]&&<SakshExtraSheet key={thread[thread.view].id} draft={thread[thread.view]} products={products} suppliers={suppliers||[]} today={indiaDateKey()} voiceBusy={Boolean(interim)||liveSpeechBusy.current} onChange={fn=>{const view=thread.view;patch(thread.id,t=>({[view]:fn(t[view])}));}} sendStatus={currentWorkspaceInput(thread,extraKinds[thread.view],thread[thread.view])} sent={lastWorkspaceInput(thread,extraKinds[thread.view],thread[thread.view].id)?.revision===thread[thread.view].revision} onSend={()=>sendWorkspace(thread.id,extraKinds[thread.view],thread[thread.view].id,thread[thread.view].revision)} onReview={()=>reviewExtra(thread.id,thread.view,thread[thread.view])}/>}
    {active&&thread.view==="countSheet"&&thread.countSheet&&<SakshCountWorkspace key={thread.countSheet.id} draft={thread.countSheet} products={products} voiceBusy={Boolean(interim)||liveSpeechBusy.current} catalogueUnavailable={loadingData||Boolean(dataError)} onChange={fn=>changeCountSheet(thread.id,fn)} sendStatus={currentWorkspaceInput(thread,"physicalCount",thread.countSheet)} sent={lastWorkspaceInput(thread,"physicalCount",thread.countSheet.id)?.revision===thread.countSheet.revision} onSend={()=>sendWorkspace(thread.id,"physicalCount",thread.countSheet.id,thread.countSheet.revision)} onOpenCount={payload=>{stopVoice();patch(thread.id,t=>t.countSheet?.id===payload.draftId&&t.countSheet.revision===payload.revision?{view:"physical count",countImport:payload}:{});}}/>}
    {threads.filter(t=>t.productSheet).map(t=><div key={t.productSheet.id} hidden={!active||thread.id!==t.id||thread.view!=="productSheet"}><Suspense fallback={<p>Loading product entry…</p>}><ProductEntry sakshDraft={t.productSheet} sakshSendStatus={currentWorkspaceInput(t,"productMaster",t.productSheet)} sakshSent={lastWorkspaceInput(t,"productMaster",t.productSheet.id)?.revision===t.productSheet.revision} onSakshSend={()=>sendWorkspace(t.id,"productMaster",t.productSheet.id,t.productSheet.revision)} sakshActive={active&&thread.id===t.id&&thread.view==="productSheet"} sakshVoiceBusy={Boolean(interim)||liveSpeechBusy.current} onSakshChange={(fn,action)=>changeProducts(t.id,fn,action)} onSakshStatus={status=>{if(status==="saving"&&activeRef.current===t.id)stopVoice();patch(t.id,x=>x.productSheet?.id===t.productSheet.id?{productSheet:{...x.productSheet,status}}:{});}} onSakshNew={()=>openProducts(t.id,true)} onSakshReceive={()=>{stopVoice();openPurchase(t.id);}}/></Suspense></div>)}
    {active&&thread.view==="purchaseSheet"&&thread.purchaseSheet&&<SakshPurchaseWorkspace key={thread.id} draft={thread.purchaseSheet} sendStatus={currentWorkspaceInput(thread,"receiveStock",thread.purchaseSheet)} sent={lastWorkspaceInput(thread,"receiveStock",thread.purchaseSheet.id)?.revision===thread.purchaseSheet.revision} onSend={()=>sendWorkspace(thread.id,"receiveStock",thread.purchaseSheet.id,thread.purchaseSheet.revision)} products={products} suppliers={suppliers||[]} voiceBusy={liveSpeechBusy.current} catalogueUnavailable={loadingData||Boolean(dataError)} onChange={fn=>changePurchase(thread.id,fn)} onDiscard={()=>discardPurchase(thread.id)} onReview={(payload,rev)=>reviewPurchase(thread.id,payload,rev)}/>}
    {threads.filter(t=>t.receivingPayload).map(t=><div key={t.receivingPayload.receiveKey} hidden={!active||thread.id!==t.id||thread.view!=="purchaseReview"}><Suspense fallback={<p>Loading purchase review…</p>}><PurchaseReceiving sakshDraft={t.receivingPayload} sakshRecoveryKey={reviewRecoveryKey(recoveryKey,t.purchaseSheet?.id)} sakshRestored={Boolean(t.receivingRestored)} sakshActive={active&&thread.id===t.id&&thread.view==="purchaseReview"} onSakshReceived={receipt=>purchaseFinished(t.id,receipt)}/></Suspense></div>)}
    {active&&thread.view==="purchasing"&&<PurchasePlanner key={thread.id} sakshDraft={thread.purchaseImport||null}/> }
    {active&&thread.view==="telegram"&&<OwnerTelegram key={thread.id} sakshDraft={thread.telegramImport||null}/> }
    {active&&thread.view==="staff"&&<OwnerStaff key={thread.id}/>}
    {active&&thread.view==="payroll"&&<OwnerPayroll key={thread.id} sakshDraft={thread.financeImport?.data?.kind!=="expense"?thread.financeImport:null}/>}
    {threads.filter(t=>t.expenseOpened||t.view==="expenses").map(t=><div key={t.id+":expense"} hidden={!active||thread.id!==t.id||thread.view!=="expenses"}><Expenses sakshMode sakshActive={active&&thread.id===t.id&&thread.view==="expenses"} sakshThread={t} sakshDraft={t.financeImport?.data?.kind==="expense"?t.financeImport:null} onSakshSend={(draft,cats)=>sendExpense(t.id,draft,cats)} onSakshDraftChange={(draft,ids=[])=>patch(t.id,x=>({expenseSheet:draft,expenseCommands:(x.expenseCommands||[]).filter(c=>!ids.includes(c.id))}))} onSakshRetire={draftId=>retireDraft(window.sessionStorage,recoveryKey,draftId)} sakshVoiceBusy={Boolean(interim)||liveSpeechBusy.current}/></div>)}
    {active&&thread.view==="profit"&&<OwnerProfit key={thread.id}/>}
    {active&&thread.view==="cameras"&&<VisionCameraWall/>}
    {active&&thread.view==="cameraSetup"&&<VisionCameras/>}
    {active&&thread.view==="productPhotos"&&<Suspense fallback={<p>Loading product photos…</p>}><ProductPhotos/></Suspense>}
    {active&&ExtraComponent&&<Suspense fallback={<p role="status">Loading existing shop workspace…</p>}><ExtraComponent key={thread.id+":"+thread.view+(thread.view==="physical count"?":"+String(thread.countImport?.revision??"none"):thread.view==="risk count"?":"+String(thread.riskCountRequest?.id??"menu"):"")} {...(thread.view==="physical count"?{sakshImport:thread.countImport||null}:thread.view==="risk count"?{sakshRiskLimit:thread.riskCountRequest?.limit??10}:thread.view==="purchase orders"?{sakshImport:thread.orderImport||null}:{})}/></Suspense>}
    </div>
    </main>
  </div>;
}
