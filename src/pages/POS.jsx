import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useShop } from "../context/ShopContext";
import { useScanner } from "../context/ScannerContext";
import { resolveBillDraft } from "../lib/sakshBillDraft.mjs";
import { useAuth } from "../context/AuthContext";
import { supabase } from "../lib/supabase";
import { probeBackendConnectivity } from "../lib/connectivity";
import { getTerminalId } from "../lib/terminalIdentity";
import { findProductByBarcode, normalizeBarcode } from "../lib/barcode";
import { getReceiptAutoPrint, setReceiptAutoPrint } from "../lib/receiptPrintPreference";
import { QUICK_BUTTONS, quickButtonView, resolveQuickButton, isQuickSnack } from "../lib/posQuickSnacks.js";
import QuickAddButtons from "../components/QuickAddButtons";
import ProductThumb from "../components/ui/ProductThumb";
import ShiftRequiredDialog from "../components/ui/ShiftRequiredDialog";
import MobileBarcodeScanner from "../components/MobileBarcodeScanner";
import { CounterFloatPanel } from "../components/CounterFloat";
import { useCounterFloat } from "../components/useCounterFloat";
import Receipt80mm from "../components/Receipt80mm";
import CounterCameraSlot from "../components/vision/CounterCameraSlot";
import { PHOTO_PICK_EVENT, notifySaleConfirmed } from "../lib/vision/saleEvents.js";
import { loadAuthoritativeReceipt } from "../lib/receipt";
import {
  loadActiveCheckoutAttempt,
  removeCheckoutAttempt,
  saveCheckoutAttempt,
  updateCheckoutAttempt,
} from "../lib/checkoutJournal";

const money=new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2});

export default function POS({sakshCommand=null,onSakshResult=null,onSakshCounterState=null,sakshScannerEnabled=true,sakshCameraEnabled=true}={}){
  const{products:regularProducts,quickSnackProducts,getStock,completeSale,stockSyncStatus}=useShop();
  const products=useMemo(()=>[...regularProducts,...(quickSnackProducts||[])],[regularProducts,quickSnackProducts]);
  const{lastScan,successBeep,errorBeep,settings:scannerSettings}=useScanner();
  const { profile } = useAuth();
  const navigate=useNavigate();

  // Help text is hidden by default so the counter screen stays clean; the "Tips" button shows it (remembered per device).
  const[showTips,setShowTips]=useState(()=>{try{return localStorage.getItem("wsp-pos-tips")==="1";}catch{return false;}});
  const toggleTips=()=>setShowTips((value)=>{const next=!value;try{localStorage.setItem("wsp-pos-tips",next?"1":"0");}catch{/* storage blocked: still toggles for this visit */}return next;});
  const[search,setSearch]=useState("");
  const[categoryFilter,setCategoryFilter]=useState("ALL");
  const[cart,setCart]=useState([]);
  const[snackMessage,setSnackMessage]=useState("");
  const cartStorageKey=useMemo(()=>`wineshop_pos_cart_v3_${profile?.shop_id||"unknown"}`,[profile?.shop_id]);
  const loadedCartKeyRef=useRef("");
  const posMountedAtRef=useRef(Date.now());
  const searchInputRef=useRef(null);
  const[paymentMethod,setPaymentMethod]=useState("CASH");
  const[paymentReference,setPaymentReference]=useState("");
  const[discount,setDiscount]=useState(0);
  const[message,setMessage]=useState("Scanner ready");
  const[unknown,setUnknown]=useState("");
  const[busy,setBusy]=useState(false);
  const[mobileScannerOpen,setMobileScannerOpen]=useState(false);
  const[autoPrint,setAutoPrint]=useState(false);
  const[shiftOpen,setShiftOpen]=useState(false);
  const[shiftLoading,setShiftLoading]=useState(true);
  const[shiftBusy,setShiftBusy]=useState(false);
  const[openingCash,setOpeningCash]=useState(0);
  const[shiftMessage,setShiftMessage]=useState("");
  const[backendReachable,setBackendReachable]=useState(false);
  const[checkoutPhase,setCheckoutPhase]=useState("EDITING");
  const[activeCheckout,setActiveCheckout]=useState(null);
  const[postSale,setPostSale]=useState(null);
  const[recoveryMessage,setRecoveryMessage]=useState("");

  const[customers,setCustomers]=useState([]);
  const[customerId,setCustomerId]=useState("");
  const[customerSummary,setCustomerSummary]=useState(null);

  const[reasons,setReasons]=useState([]);
  const[reasonCodeId,setReasonCodeId]=useState("");
  const[reasonNote,setReasonNote]=useState("");
  const[approvalRequestId,setApprovalRequestId]=useState("");
  const[approvalStatus,setApprovalStatus]=useState("");

  const[couponCode,setCouponCode]=useState("");
  const[loyaltyPoints,setLoyaltyPoints]=useState(0);
  const[storeCreditAmount,setStoreCreditAmount]=useState(0);
  const[giftVoucherCode,setGiftVoucherCode]=useState("");
  const[quote,setQuote]=useState(null);

  const active=regularProducts.filter((p)=>p.active);
  useEffect(()=>{
    onSakshCounterState?.(Boolean(cart.length||busy||shiftBusy||checkoutPhase!=="EDITING"||postSale));
  },[cart.length,busy,shiftBusy,checkoutPhase,postSale,onSakshCounterState]);
  const checkoutUserId=profile?.user_id||profile?.id||"";
  const shiftStorageKey=useMemo(
    ()=>`wineshop_open_shift_v1_${profile?.shop_id||"shop"}_${profile?.user_id||"user"}`,
    [profile?.shop_id,profile?.user_id],
  );

  const refreshShiftState=useCallback(async()=>{
    if(!profile?.shop_id||!profile?.user_id){
      setShiftOpen(false);
      setShiftLoading(false);
      return false;
    }

    const connectivity=await probeBackendConnectivity().catch(()=>({reachable:false}));
    setBackendReachable(Boolean(connectivity.reachable));

    if(!connectivity.reachable){
      const cached=sessionStorage.getItem(shiftStorageKey);
      setShiftOpen(Boolean(cached));
      setShiftLoading(false);
      setShiftMessage(
        cached
          ?"Backend is temporarily unreachable. Using the shift verified earlier in this browser session."
          :"Connect to WineShopPOS backend to verify or start your shift.",
      );
      return Boolean(cached);
    }

    setShiftLoading(true);
    const{data,error}=await supabase.rpc("current_shift_state_v2");

    if(error){
      setShiftOpen(false);
      setShiftMessage(error.message||"Unable to verify your shift.");
      setShiftLoading(false);
      return false;
    }

    const isOpen=data?.status==="OPEN";
    setShiftOpen(isOpen);

    if(data?.status==="CLOSE_REQUIRED"){
      setShiftMessage("A previous-day shift still needs reconciliation. Start today's shift with the button below.");
    }else if(data?.status==="CLOSE_REQUESTED"){
      setShiftMessage("Your latest shift is awaiting manager close approval.");
    }else{
      setShiftMessage("");
    }

    if(isOpen&&data?.id)sessionStorage.setItem(shiftStorageKey,data.id);
    else sessionStorage.removeItem(shiftStorageKey);

    setShiftLoading(false);
    return isOpen;
  },[profile?.shop_id,profile?.user_id,shiftStorageKey]);

  useEffect(()=>{
    void refreshShiftState();
    const online=()=>void refreshShiftState();
    const visible=()=>{if(document.visibilityState==="visible")void refreshShiftState();};
    window.addEventListener("online",online);
    document.addEventListener("visibilitychange",visible);
    return()=>{
      window.removeEventListener("online",online);
      document.removeEventListener("visibilitychange",visible);
    };
  },[refreshShiftState]);

  async function startShiftFromPOS(){
    const connectivity=await probeBackendConnectivity().catch(()=>({reachable:false}));
    setBackendReachable(Boolean(connectivity.reachable));

    if(!connectivity.reachable){
      setShiftMessage("WineShopPOS backend is not reachable. Connect before starting a shift.");
      return;
    }

    const amount=Number(openingCash||0);
    if(!Number.isFinite(amount)||amount<0){
      setShiftMessage("Opening Cash must be zero or a positive amount.");
      return;
    }

    setShiftBusy(true);
    setShiftMessage("");
    const{data,error}=await supabase.rpc("open_shift_v2",{
      p_opening_cash:amount,
      p_notes:"Shift opened from POS billing gate.",
      p_terminal_id:getTerminalId(),
    });
    setShiftBusy(false);

    if(error){
      setShiftMessage(error.message||"Unable to start shift.");
      await refreshShiftState();
      return;
    }

    const shiftId=data?.shift_id||data?.id||data;
    if(shiftId)sessionStorage.setItem(shiftStorageKey,String(shiftId));
    setShiftOpen(true);
    setShiftMessage("");
    setMessage("Shift opened. POS billing is ready.");
    searchInputRef.current?.focus();
  }

  function requireOpenShift(){
    if(shiftLoading||!shiftOpen){
      setMessage("Start your shift before making any bill.");
      errorBeep();
      return false;
    }
    return true;
  }

  useEffect(()=>{
    setAutoPrint(getReceiptAutoPrint(profile?.shop_id));
  },[profile?.shop_id]);

  useEffect(()=>{
    searchInputRef.current?.focus();
  },[]);

  // Keep the whole bill panel (and its Complete Sale button) inside the screen: the panel's
  // height follows where it currently sits, so the item list scrolls instead of the page.
  const cartPanelRef=useRef(null);
  useEffect(()=>{
    let frame=0;
    const fit=()=>{
      frame=0;
      const panel=cartPanelRef.current;
      if(!panel)return;
      if(window.innerWidth<=980){panel.style.removeProperty("--pos-cart-max");return;}
      const top=Math.max(panel.getBoundingClientRect().top,0);
      panel.style.setProperty("--pos-cart-max",`${Math.max(360,Math.floor(window.innerHeight-top-12))}px`);
    };
    const queue=()=>{if(!frame)frame=window.requestAnimationFrame(fit);};
    fit();
    window.addEventListener("resize",queue);
    window.addEventListener("scroll",queue,{passive:true,capture:true});
    return()=>{
      if(frame)window.cancelAnimationFrame(frame);
      window.removeEventListener("resize",queue);
      window.removeEventListener("scroll",queue,{capture:true});
    };
  },[]);

  function toggleAutoPrint(){
    const next=!autoPrint;
    setAutoPrint(next);
    setReceiptAutoPrint(profile?.shop_id,next);
    setMessage(`Automatic receipt print ${next?"enabled":"disabled"} on this device.`);
  }

  useEffect(()=>{
    if(!profile?.shop_id||!products.length||loadedCartKeyRef.current===cartStorageKey)return;
    try{
      const saved=JSON.parse(sessionStorage.getItem(cartStorageKey)||"[]");
      const restored=Array.isArray(saved)?saved.map((row)=>{
        const product=products.find((p)=>p.id===row.productId&&p.active);
        if(!product)return null;
        return {product,quantity:Math.max(1,Number(row.quantity||1)),unitPrice:Number(row.unitPrice??product.price)};
      }).filter(Boolean):[];
      setCart(restored);
    }catch{sessionStorage.removeItem(cartStorageKey);setCart([]);}
    finally{loadedCartKeyRef.current=cartStorageKey;}
  },[cartStorageKey,profile?.shop_id,products]);

  useEffect(()=>{
    if(loadedCartKeyRef.current!==cartStorageKey)return;
    const snapshot=cart.map((i)=>({productId:i.product.id,quantity:Number(i.quantity),unitPrice:Number(i.unitPrice??i.product.price)}));
    if(snapshot.length)sessionStorage.setItem(cartStorageKey,JSON.stringify(snapshot));
    else sessionStorage.removeItem(cartStorageKey);
  },[cart,cartStorageKey]);

  const results=useMemo(()=>{
    const q=search.trim().toLowerCase();
    if(!q)return[];
    return active.filter((p)=>[p.name,p.brand,p.sku,p.barcode].some((v)=>String(v).toLowerCase().includes(q))).slice(0,8);
  },[search,active]);

  useEffect(()=>{
    let cancelled=false;
    void (async()=>{
      const connectivity=await probeBackendConnectivity().catch(()=>({reachable:false}));
      if(cancelled||!connectivity.reachable)return;
      const[c,r]=await Promise.all([
        supabase.from("customers").select("id,full_name,mobile").eq("active",true).order("full_name").limit(300),
        supabase.from("reason_codes").select("id,category,code,label,requires_note").in("category",["DISCOUNT_OVERRIDE","PRICE_OVERRIDE"]).eq("active",true).order("sort_order")
      ]);
      if(cancelled)return;
      setCustomers(c.data||[]);
      setReasons(r.data||[]);
    })();
    return()=>{cancelled=true};
  },[]);

  function clearApproval(){setApprovalRequestId("");setApprovalStatus("")}
  function clearQuote(){setQuote(null)}
  function pricingChanged(){clearApproval();clearQuote()}
  function qty(id){return cart.find((i)=>i.product.id===id)?.quantity||0}

  async function loadCustomerSummary(id){
    setCustomerId(id);
    clearQuote();
    setLoyaltyPoints(0);
    setStoreCreditAmount(0);
    if(!id){setCustomerSummary(null);return}
    const{data,error}=await supabase.rpc("customer_commercial_summary",{p_customer_id:id});
    if(error){setCustomerSummary(null);setMessage("Unable to load loyalty/store-credit balance.");return}
    setCustomerSummary(data);
  }

  function add(p){
    if(checkoutPhase!=="EDITING"||postSale){setMessage("Checkout is locked until the current transaction is resolved.");return false;}
    if(!requireOpenShift())return false;
    if(Number(p.price)<=0){errorBeep();setMessage(`${p.name} has no selling price. Edit the product before billing.`);return false;}
    const stock=getStock(p.id);
    if(!isQuickSnack(p)&&qty(p.id)>=stock){
      errorBeep();
      setMessage(`Only ${stock} unit(s) available for ${p.name}.`);
      return false;
    }
    setCart((rows)=>{
      const current=rows.find((i)=>i.product.id===p.id);
      return current
        ? rows.map((i)=>i.product.id===p.id?{...i,quantity:i.quantity+1}:i)
        : [...rows,{product:p,quantity:1,unitPrice:Number(p.price)}];
    });
    pricingChanged();
    setUnknown("");
    setMessage(`${p.name} added.`);
    successBeep();
    return true;
  }

  // Returns {ok,text,short} so the floating bill can show the same message (short form) as the main screen.
  function addQuickButton(button){
    if(checkoutPhase!=="EDITING"||busy||postSale)return {ok:false,text:"Checkout in progress. Open the app."};
    const match=resolveQuickButton(regularProducts,button);
    let text="";
    let short="";
    if(match.status==="AMBIGUOUS"){
      text=`More than one active product matches ₹${button.price} ${button.label}. Keep only one active.`;
      short=`₹${button.price}: several products match`;
    }else if(match.status!=="READY"){
      text=`Add an active product with "${button.keyword}" in its name and selling price ₹${button.price} to use this button.`;
      short=`₹${button.price} button not set up yet`;
    }else if(add(match.product)){
      setSnackMessage("");
      return {ok:true,text:`${match.product.name} added.`};
    }else{
      text="Not added. Check stock, the open shift and checkout status.";
      short=`${match.product.name} not added (stock?)`;
    }
    setSnackMessage(text);
    return {ok:false,text,short};
  }

  function processBarcode(code){
    if(!sakshScannerEnabled)return {ok:false,status:"WORKSPACE_LOCKED",message:"Scanner is reserved for the current Luna workspace."};
    if(checkoutPhase!=="EDITING"||postSale){
      setMessage("Finish the current checkout confirmation before scanning the next customer.");
      return {ok:false,status:"CHECKOUT_LOCKED",message:"Checkout confirmation is active."};
    }
    const normalized=normalizeBarcode(code);
    const p=findProductByBarcode(active,normalized);
    if(!p){
      errorBeep();
      setUnknown(normalized);
      setMessage(`PRODUCT NOT FOUND: ${normalized}`);
      return {
        ok:false,
        status:"PRODUCT_NOT_FOUND",
        barcode:normalized,
        message:`Product not found on PC: ${normalized}`,
      };
    }

    const added=add(p);
    return added
      ? {
          ok:true,
          status:"ADDED_TO_CART",
          barcode:normalized,
          productName:p.name,
          message:`${p.name} added to PC cart.`,
        }
      : {
          ok:false,
          status:"NOT_ADDED",
          barcode:normalized,
          productName:p.name,
          message:`${p.name} was received by PC but could not be added to the cart.`,
        };
  }

  // Photo to bill: the cashier tapped a suggested product; add it exactly like a scan would.
  useEffect(()=>{
    function onPhotoPick(e){
      if(!sakshScannerEnabled){e.detail?.respond?.(false);return;}
      const p=active.find((x)=>x.id===e.detail?.productId);
      const ok=p?add(p):false;
      e.detail?.respond?.(ok);
    }
    window.addEventListener(PHOTO_PICK_EVENT,onPhotoPick);
    return()=>window.removeEventListener(PHOTO_PICK_EVENT,onPhotoPick);
  });

  useEffect(()=>{
    if(!lastScan?.barcode||!sakshScannerEnabled)return;
    const scannedAt=Date.parse(lastScan.at||"");
    if(Number.isFinite(scannedAt)&&scannedAt<posMountedAtRef.current)return;
    processBarcode(lastScan.barcode);
  },[lastScan?.id]);

  // DEV SAKSH adapter: reuse the existing cart engine, never submit a payment.
  const handledSakshCommand=useRef(null);
  useEffect(()=>{
    if(!sakshCommand?.id||handledSakshCommand.current===sakshCommand.id)return;
    handledSakshCommand.current=sakshCommand.id;
    if(checkoutPhase!=="EDITING"||postSale||busy){onSakshResult?.("Resolve the current checkout first.");return;}
    if(sakshCommand.type==="draft"){
      if(!requireOpenShift()){onSakshResult?.("Open your shift before adding this draft.",false);return;}
      const resolved=resolveBillDraft(sakshCommand.rows,regularProducts,cart,getStock,isQuickSnack);
      if(!resolved.ok){onSakshResult?.(resolved.error,false);return;}
      setCart(previous=>{
        const next=[...previous];
        for(const row of resolved.rows){
          const i=next.findIndex(x=>x.product.id===row.product.id);
          if(i>=0)next[i]={...next[i],quantity:next[i].quantity+row.quantity};
          else next.push({product:row.product,quantity:row.quantity,unitPrice:Number(row.product.price)});
        }
        return next;
      });
      pricingChanged();setUnknown("");setMessage("Reviewed draft added to cart.");successBeep();
      onSakshResult?.("Draft added to the existing cart. Review the total and payment before checkout.",true);
    }else if(sakshCommand.type==="search"){
      setSearch(String(sakshCommand.query||"").slice(0,120));
      onSakshResult?.("Showing matching catalogue products. Select the correct pack.");
    }else if(sakshCommand.type==="add"){
      const query=String(sakshCommand.query||"").trim().toLowerCase();
      const matches=active.filter(p=>String(p.name||"").trim().toLowerCase()===query);
      if(!query||matches.length!==1){
        setSearch(query.slice(0,120));
        onSakshResult?.("I need one exact product match. Choose the correct catalogue item.");
        return;
      }
      const ok=add(matches[0]);
      onSakshResult?.(ok?matches[0].name+" added to the bill.":"Not added. Check the billing panel for stock or shift requirements.");
    }else if(sakshCommand.type==="payment"&&["CASH","UPI","CARD"].includes(sakshCommand.method)){
      setPaymentMethod(sakshCommand.method);
      onSakshResult?.(sakshCommand.method+" selected. No payment recorded. Review and confirm the existing checkout.");
    }
  },[sakshCommand?.id]);

  function removeItem(id){
    if(checkoutPhase!=="EDITING")return;
    pricingChanged();setCart((rows)=>rows.filter((x)=>x.product.id!==id));
    setMessage("Product removed from current bill.");
  }

  function change(id,d){
    if(checkoutPhase!=="EDITING")return;
    const item=cart.find((x)=>x.product.id===id);
    if(!item)return;
    const next=item.quantity+d;
    if(next<=0){pricingChanged();return setCart((rows)=>rows.filter((x)=>x.product.id!==id))}
    if(!isQuickSnack(item.product)&&next>getStock(id)){errorBeep();setMessage(`Only ${getStock(id)} unit(s) available.`);return}
    pricingChanged();
    setCart((rows)=>rows.map((x)=>x.product.id===id?{...x,quantity:next}:x));
  }

  function setUnitPrice(id,value){
    if(checkoutPhase!=="EDITING"||isQuickSnack(cart.find(x=>x.product.id===id)?.product))return;
    pricingChanged();
    setCart((rows)=>rows.map((x)=>x.product.id===id?{...x,unitPrice:Math.max(0,Number(value||0))}:x));
  }

  const subtotal=cart.reduce((sum,item)=>sum+Number(item.unitPrice??item.product.price)*item.quantity,0);
  const disc=Math.max(0,Number(discount||0));
  const manualTotal=Math.max(0,subtotal-disc);
  const hasPriceOverride=cart.some((item)=>Math.abs(Number(item.unitPrice??item.product.price)-Number(item.product.price))>0.001);
  const needsReason=disc>0||hasPriceOverride;

  const visibleReasons=useMemo(()=>{
    if(hasPriceOverride&&disc>0)return reasons;
    if(hasPriceOverride)return reasons.filter((r)=>r.category==="PRICE_OVERRIDE");
    if(disc>0)return reasons.filter((r)=>r.category==="DISCOUNT_OVERRIDE");
    return[];
  },[reasons,hasPriceOverride,disc]);

  function pricingItems(){
    return cart.map((i)=>({
      product_id:i.product.id,
      quantity:Number(i.quantity),
      unit_price:Number(i.unitPrice??i.product.price)
    }));
  }

  async function requestApproval(){
    if(!reasonCodeId){setMessage("Select a standardized reason first.");return}
    const selected=reasons.find((r)=>r.id===reasonCodeId);
    if(selected?.requires_note&&!reasonNote.trim()){setMessage("This reason requires a note.");return}

    setBusy(true);
    const{data,error}=await supabase.rpc("request_sale_override",{
      p_items:pricingItems(),
      p_discount:disc,
      p_reason_code_id:reasonCodeId,
      p_note:reasonNote.trim()||null
    });
    setBusy(false);

    if(error){
      if(/within cashier policy/i.test(error.message||"")){
        setMessage("This pricing is within cashier policy. Complete the sale normally.");
      }else setMessage(error.message||"Unable to request approval.");
      return;
    }

    setApprovalRequestId(data);
    setApprovalStatus("PENDING");
    setMessage("Approval requested. Manager/Admin can review it in Day & Staff → Waiting for Approval.");
  }

  async function refreshApproval(){
    if(!approvalRequestId)return;
    const{data,error}=await supabase.from("sale_override_requests").select("status").eq("id",approvalRequestId).single();
    if(error){setMessage("Unable to refresh approval status.");return}
    setApprovalStatus(data.status);
    setMessage(`Override approval status: ${data.status}.`);
  }

  async function previewBenefits(){
    if(!cart.length){setMessage("Add products before calculating rewards.");return}
    setBusy(true);
    const{data,error}=await supabase.rpc("commercial_quote",{
      p_customer_id:customerId||null,
      p_coupon_code:couponCode.trim()||null,
      p_subtotal:subtotal,
      p_manual_discount:disc,
      p_requested_points:Number(loyaltyPoints||0),
      p_store_credit_amount:Number(storeCreditAmount||0),
      p_gift_voucher_code:giftVoucherCode.trim()||null
    });
    setBusy(false);
    if(error){setQuote(null);setMessage(error.message||"Unable to calculate commercial benefits.");return}
    setQuote(data);
    setMessage("Rewards and tender preview calculated. Final values are revalidated by the database at checkout.");
  }

  function clearDraftAfterCommit(){
    sessionStorage.removeItem(cartStorageKey);
    setCart([]);
    setDiscount(0);
    setPaymentMethod("CASH");
    setPaymentReference("");
    setCustomerId("");
    setCustomerSummary(null);
    setReasonCodeId("");
    setReasonNote("");
    clearApproval();
    setCouponCode("");
    setLoyaltyPoints(0);
    setStoreCreditAmount(0);
    setGiftVoucherCode("");
    setQuote(null);
    setUnknown("");
    setSearch("");
  }

  function savedCartRows(saved){
    const rows=saved?.payload?.cart||[];
    return rows.map((row)=>{
      const product=products.find((candidate)=>candidate.id===row.productId&&candidate.active);
      if(!product)return null;
      return{
        product,
        quantity:Number(row.quantity),
        unitPrice:Number(row.unitPrice ?? product.price)
      };
    }).filter(Boolean);
  }

  function checkoutJournalPayload(){
    return{
      cart:cart.map((item)=>({
        productId:item.product.id,
        quantity:Number(item.quantity),
        unitPrice:Number(item.unitPrice ?? item.product.price)
      })),
      paymentMethod,
      options:{
        discount:disc,
        paymentReference,
        reasonCodeId:reasonCodeId||null,
        reasonNote,
        overrideRequestId:approvalRequestId||null,
        customerId:customerId||null,
        couponCode,
        loyaltyPoints:Number(loyaltyPoints||0),
        storeCreditAmount:Number(storeCreditAmount||0),
        giftVoucherCode
      }
    };
  }

  async function showConfirmedSale(saleId,checkoutId,{autoPrintRequested=false,recovered=false}={}){
    let receipt=null;
    let receiptError="";
    try{
      receipt=await loadAuthoritativeReceipt(saleId);
    }catch(error){
      receiptError=error?.message||"Receipt details are temporarily unavailable.";
    }

    try{
      await updateCheckoutAttempt(checkoutId,{
        status:"CONFIRMED",
        saleId,
        lastError:receiptError||null
      });
    }catch{
      // Server confirmation is authoritative even if local recovery metadata cannot update.
    }

    clearDraftAfterCommit();
    setActiveCheckout((current)=>current?{...current,status:"CONFIRMED",saleId}:current);
    setCheckoutPhase("CONFIRMED");
    setPostSale({
      checkoutId,
      saleId,
      receipt,
      receiptError,
      autoPrintRequested:Boolean(autoPrintRequested),
      recovered:Boolean(recovered)
    });
    setBusy(false);
    successBeep();
    notifySaleConfirmed(saleId,receipt);
  }

  async function retryUnknownCheckout(){
    if(!activeCheckout?.id){
      setRecoveryMessage("No recoverable checkout identity is available.");
      return;
    }
    const connectivity=await probeBackendConnectivity().catch(()=>({reachable:false}));
    setBackendReachable(Boolean(connectivity.reachable));
    if(!connectivity.reachable){
      setRecoveryMessage("Reconnect to the WineShopPOS backend before retrying this same checkout. Do not create a new payment.");
      return;
    }
    if(!activeCheckout.payload){
      setRecoveryMessage("Encrypted checkout payload cannot be read. Keep this checkout blocked and resolve it from Sales/manager review.");
      return;
    }

    const retryCart=savedCartRows(activeCheckout);
    if(retryCart.length!==(activeCheckout.payload.cart||[]).length){
      setRecoveryMessage("A product from the saved checkout is unavailable. Do not create a new payment; resolve this checkout first.");
      return;
    }

    setBusy(true);
    setCheckoutPhase("SUBMITTING");
    const saved=activeCheckout.payload;
    const r=await completeSale(retryCart,saved.paymentMethod,{
      ...(saved.options||{}),
      checkoutId:activeCheckout.id,
      retryingUnknown:true
    });

    if(r.ok&&!r.offline){
      await showConfirmedSale(r.sale.id,activeCheckout.id,{
        autoPrintRequested:Boolean(activeCheckout.autoPrintRequested),
        recovered:true
      });
      return;
    }

    setBusy(false);
    if(r.unknown){
      setCheckoutPhase("UNKNOWN");
      setRecoveryMessage(r.message);
      await updateCheckoutAttempt(activeCheckout.id,{status:"UNKNOWN",lastError:r.message}).catch(()=>null);
      return;
    }

    const restored=savedCartRows(activeCheckout);
    if(restored.length) setCart(restored);
    const options=saved.options||{};
    setPaymentMethod(saved.paymentMethod||"CASH");
    setDiscount(options.discount||0);
    setPaymentReference(options.paymentReference||"");
    setReasonCodeId(options.reasonCodeId||"");
    setReasonNote(options.reasonNote||"");
    setApprovalRequestId(options.overrideRequestId||"");
    setCustomerId(options.customerId||"");
    setCouponCode(options.couponCode||"");
    setLoyaltyPoints(options.loyaltyPoints||0);
    setStoreCreditAmount(options.storeCreditAmount||0);
    setGiftVoucherCode(options.giftVoucherCode||"");
    setCheckoutPhase("EDITING");
    setRecoveryMessage(r.message||"The previous checkout was definitively rejected. Review the cart before paying again.");
    await removeCheckoutAttempt(activeCheckout.id).catch(()=>null);
    setActiveCheckout(null);
  }

  async function startNewSale(){
    const id=postSale?.checkoutId;
    if(id)await removeCheckoutAttempt(id).catch(()=>null);
    setPostSale(null);
    setActiveCheckout(null);
    setCheckoutPhase("EDITING");
    setRecoveryMessage("");
    setMessage("Scanner ready");
    window.setTimeout(()=>searchInputRef.current?.focus(),0);
  }

  useEffect(()=>{
    if(!profile?.shop_id||!checkoutUserId)return undefined;
    let cancelled=false;

    void (async()=>{
      try{
        const saved=await loadActiveCheckoutAttempt(profile.shop_id,checkoutUserId);
        if(!saved||cancelled)return;

        setActiveCheckout(saved);
        setCheckoutPhase("RECOVERING");
        setRecoveryMessage("Checking the previous checkout before allowing another payment...");

        const{data,error}=await supabase.rpc("resolve_checkout_v2",{
          p_checkout_id:saved.id,
          p_terminal_id:getTerminalId()
        });
        if(cancelled)return;

        if(error){
          setCheckoutPhase("UNKNOWN");
          setRecoveryMessage("Previous checkout status could not be verified. Do not repeat payment; retry the same checkout.");
          return;
        }

        if(data?.status==="CONFIRMED"&&data?.sale_id){
          await showConfirmedSale(data.sale_id,saved.id,{
            autoPrintRequested:Boolean(saved.autoPrintRequested),
            recovered:true
          });
          return;
        }

        if(data?.status==="FAILED"){
          setCheckoutPhase("EDITING");
          setRecoveryMessage(data.message||"Previous checkout was rejected before a sale was committed.");
          await removeCheckoutAttempt(saved.id).catch(()=>null);
          setActiveCheckout(null);
          return;
        }

        setCheckoutPhase("UNKNOWN");
        setRecoveryMessage("A previous checkout is unresolved. Retry the same checkout ID before starting another sale.");
      }catch(error){
        if(cancelled)return;
        setCheckoutPhase("UNKNOWN");
        setRecoveryMessage(error?.message||"Previous checkout recovery failed. Do not repeat payment.");
      }
    })();

    return()=>{cancelled=true};
  },[profile?.shop_id,checkoutUserId]);

  useEffect(()=>{
    if(!postSale?.receipt||!autoPrint||postSale.autoPrintRequested)return undefined;
    let cancelled=false;

    void (async()=>{
      try{
        await updateCheckoutAttempt(postSale.checkoutId,{autoPrintRequested:true});
      }catch{
        if(!cancelled)setMessage("Automatic print was skipped because the print request could not be safely recorded. Use Print Receipt manually.");
        return;
      }
      if(cancelled)return;
      setPostSale((current)=>current?{...current,autoPrintRequested:true}:current);
      window.setTimeout(()=>window.print(),350);
    })();

    return()=>{cancelled=true};
  },[postSale?.checkoutId,postSale?.receipt,postSale?.autoPrintRequested,autoPrint]);

  async function checkout(){
    if(checkoutPhase!=="EDITING"){
      setMessage("Resolve the current checkout before taking another payment.");
      return;
    }
    if(!requireOpenShift())return;
    if(cart.some((i)=>Number(i.unitPrice??i.product.price)<=0)){setMessage("Cart contains a product with no selling price. Remove it or edit the product first.");return;}
    if(needsReason&&!reasonCodeId){setMessage("Select a standardized reason for this manual override.");return}
    const selected=reasons.find((r)=>r.id===reasonCodeId);
    if(needsReason&&selected?.requires_note&&!reasonNote.trim()){setMessage("This reason requires a note.");return}

    const checkoutId=crypto.randomUUID();
    const payload=checkoutJournalPayload();
    let saved;

    try{
      saved=await saveCheckoutAttempt({
        id:checkoutId,
        shopId:profile.shop_id,
        userId:checkoutUserId,
        payload
      });
    }catch(error){
      setMessage(error?.message||"Secure checkout recovery storage is unavailable. Billing is blocked for safety.");
      errorBeep();
      return;
    }

    setActiveCheckout(saved);
    setCheckoutPhase("SUBMITTING");
    setRecoveryMessage("");
    setBusy(true);

    const r=await completeSale(cart,paymentMethod,{
      ...payload.options,
      checkoutId
    });

    if(!r.ok){
      setBusy(false);
      if(r.unknown){
        setCheckoutPhase("UNKNOWN");
        setRecoveryMessage(r.message);
        setMessage(r.message);
        await updateCheckoutAttempt(checkoutId,{status:"UNKNOWN",lastError:r.message}).catch(()=>null);
        errorBeep();
        return;
      }

      await removeCheckoutAttempt(checkoutId).catch(()=>null);
      setActiveCheckout(null);
      setCheckoutPhase("EDITING");

      if(/SHIFT_REQUIRED/i.test(r.message||"")){
        setShiftOpen(false);
        sessionStorage.removeItem(shiftStorageKey);
        setMessage("Start your shift before making any bill.");
        errorBeep();
        return;
      }
      if(/OVERRIDE_APPROVAL_REQUIRED/i.test(r.message||"")){
        setMessage("This price change requires manager approval.");
        return;
      }
      if(/OVERRIDE_NOT_APPROVED/i.test(r.message||"")){
        setApprovalStatus("PENDING");setMessage("Approval is still pending.");return;
      }
      if(/OVERRIDE_REQUEST_CHANGED/i.test(r.message||"")){
        clearApproval();setMessage("Cart pricing changed after approval. Request a new approval.");return;
      }
      errorBeep();setMessage(r.message);return;
    }

    if(r.offline){
      await removeCheckoutAttempt(checkoutId).catch(()=>null);
      setActiveCheckout(null);
      setCheckoutPhase("EDITING");
      clearDraftAfterCommit();
      setBusy(false);
      successBeep();
      setMessage(r.message);
      return;
    }

    await showConfirmedSale(r.sale.id,checkoutId);
  }

  const finalDue=quote?Number(quote.external_payment_due||0):manualTotal;
  const categoryOptions=[
    "ALL",
    ...Array.from(new Set(active.map((p)=>String(p.category||"").trim()).filter(Boolean))),
  ];
  const quickProducts=active
    .filter((p)=>categoryFilter==="ALL"||p.category===categoryFilter)
    .slice(0,18);
  const displayProducts=search.trim()?results:quickProducts;
  const cartUnits=cart.reduce((sum,item)=>sum+Number(item.quantity||0),0);

  // Same resets as the Clear Bill button (kept in step by tests/counter_float.test.mjs).
  function clearIdleBill(){
    sessionStorage.removeItem(cartStorageKey);
    setCart([]);
    setDiscount(0);
    setPaymentMethod("CASH");
    setPaymentReference("");
    setCustomerId("");
    setCustomerSummary(null);
    setReasonCodeId("");
    setReasonNote("");
    clearApproval();
    setCouponCode("");
    setLoyaltyPoints(0);
    setStoreCreditAmount(0);
    setGiftVoucherCode("");
    setQuote(null);
    setUnknown("");
    setSearch("");
    setMessage("Idle bill cleared.");
  }

  // Brings back the items of an idle-cleared bill; only onto an empty, editable bill.
  function restoreFloatRows(rows){
    if(checkoutPhase!=="EDITING"||postSale||cart.length||!Array.isArray(rows))return false;
    const restored=rows.map((row)=>{
      const product=products.find((p)=>p.id===row.productId&&p.active);
      if(!product)return null;
      return {product,quantity:Math.max(1,Number(row.quantity||1)),unitPrice:Number(row.unitPrice??product.price)};
    }).filter(Boolean);
    if(!restored.length)return false;
    setCart(restored);
    pricingChanged();
    setMessage("Last bill restored.");
    return true;
  }

  // Quick-add buttons: one view list feeds both the main screen and the floating bill.
  const quickItems=useMemo(
    ()=>QUICK_BUTTONS.map((button)=>quickButtonView(regularProducts,button,getStock)),
    [regularProducts,getStock],
  );
  const floatSaleBlocked=needsReason&&!reasonCodeId?"Discount or price change needs a reason. Finish in the app.":"";

  const counterFloat=useCounterFloat({
    cart,
    discount,
    locked:!sakshScannerEnabled||checkoutPhase!=="EDITING"||Boolean(postSale)||busy,
    donePhase:Boolean(postSale),
    scannerSettings,
    onScan:processBarcode,
    onClearBill:clearIdleBill,
    onRestoreRows:restoreFloatRows,
    onNewSale:startNewSale,
    quickItems,
    onQuickAdd:addQuickButton,
    paymentMethod,
    onPaymentMethod:setPaymentMethod,
    sale:{
      label:backendReachable?`Complete sale · ${money.format(finalDue)}`:"Save offline sale",
      blocked:floatSaleBlocked,
    },
    // Same checkout() the main Complete Sale button runs: same safety journal, same server call.
    onCompleteSale:checkout,
  });

  if(postSale){
    return <div className="invoice-page pos-page">
      <div className="page-heading no-print">
        <div>
          <h2>✓ SALE COMPLETED</h2>
          <p>{postSale.recovered?"Recovered safely from the saved checkout identity.":"The server committed this sale."} Printer or receipt problems do not change sale status.</p>
        </div>
        <div className="button-row">
          <button type="button" className="secondary-button" onClick={()=>navigate("/pos/sales")}>View Sales</button>
          {postSale.receipt?<button type="button" className="secondary-button" onClick={()=>window.print()}>Print Receipt</button>:null}
          <button type="button" className="primary-button" onClick={startNewSale}>New Sale</button>
        </div>
      </div>
      {postSale.receipt
        ?<Receipt80mm sale={postSale.receipt}/>
        :<div className="panel"><h3>Sale confirmed</h3><p>{postSale.receiptError||"Receipt details are temporarily unavailable."}</p><p><strong>Do not repeat payment.</strong></p></div>}
      {counterFloat.portal}
    </div>;
  }

  return <div className={showTips?"pos-page pos-v5h":"pos-page pos-v5h pos-tips-hidden"}>
    {!shiftOpen ? <ShiftRequiredDialog
      loading={shiftLoading}
      online={backendReachable}
      openingCash={openingCash}
      onOpeningCash={setOpeningCash}
      onStart={startShiftFromPOS}
      busy={shiftBusy}
      message={shiftMessage}
    /> : null}
    {checkoutPhase==="UNKNOWN"||checkoutPhase==="RECOVERING"?<div className="purchase-message error" style={{marginBottom:12}}>
      <strong>{checkoutPhase==="RECOVERING"?"Checking previous checkout":"CHECKOUT STATUS UNKNOWN"}</strong>
      <p>{recoveryMessage||"Do not repeat payment."}</p>
      {checkoutPhase==="UNKNOWN"?<button type="button" className="primary-button" disabled={busy||!backendReachable} onClick={retryUnknownCheckout}>{busy?"Checking...":"Retry Same Checkout"}</button>:null}
    </div>:null}
    <div className="page-heading pos-v5h-heading">
      <div className="pos-v5h-title">
        <h2>Fast POS Billing</h2>
        <span className={`pos-v5h-connection ${backendReachable?"online":"offline"}`}>{backendReachable?"ONLINE":"OFFLINE"}</span>
        <span className={`pos-v5h-connection ${stockSyncStatus==="LIVE"?"online":"offline"}`}>STOCK {stockSyncStatus}</span>
        <span className={`pos-v5h-connection ${checkoutPhase==="EDITING"?"online":"offline"}`}>{checkoutPhase==="EDITING"?"Barcode Scanner ready":"SCANNER LOCKED"}</span>
        <p className="pos-help">Scan or tap products, check the bill, take payment. Advanced controls stay out of the way until needed.</p>
      </div>
      <div className="button-row pos-v5h-top-actions">
        <button type="button" className="secondary-button pos-tips-toggle" aria-pressed={showTips} title={showTips?"Hide help text":"Show help text"} onClick={toggleTips}><span aria-hidden="true">?</span> {showTips?"Hide tips":"Tips"}</button>
        <button type="button" className="secondary-button" onClick={toggleAutoPrint}>Auto Print: {autoPrint?"ON":"OFF"}</button>
        <button
          type="button"
          className="secondary-button pos-v5h-clear"
          disabled={!cart.length||checkoutPhase!=="EDITING"}
          onClick={()=>{
            sessionStorage.removeItem(cartStorageKey);
            setCart([]);
            setDiscount(0);
            setPaymentMethod("CASH");
            setPaymentReference("");
            setCustomerId("");
            setCustomerSummary(null);
            setReasonCodeId("");
            setReasonNote("");
            clearApproval();
            setCouponCode("");
            setLoyaltyPoints(0);
            setStoreCreditAmount(0);
            setGiftVoucherCode("");
            setQuote(null);
            setUnknown("");
            setSearch("");
            setMessage("Current bill cleared.");
            searchInputRef.current?.focus();
          }}
        >
          Clear Bill
        </button>
      </div>
    </div>

    {unknown?<div className="product-not-found pos-v5h-unknown">
      <strong>PRODUCT NOT FOUND</strong><span>{unknown}</span>
      <span className="muted-text">Nothing is saved unless you choose Add Product.</span>
      <button type="button" className="primary-button" onClick={()=>navigate(`/products/new?barcode=${encodeURIComponent(unknown)}`)}>Add Product with this Barcode</button>
      <button type="button" className="secondary-button" onClick={()=>{setUnknown("");setMessage("Scanner ready");searchInputRef.current?.focus();}}>× Ignore / Continue</button>
    </div>:null}

    <div className="pos-v5h-shell">
      <section className="pos-v5h-catalog">
        <div className="panel pos-v5h-search-dock">
          <div className="pos-v5h-search-meta">
            <div><strong>Scan barcode or search product</strong></div>
            <div className="pos-v5h-search-tools">
              <small>{active.length} active products</small>
              <button type="button" className="text-button" onClick={()=>setMobileScannerOpen(true)} disabled={checkoutPhase!=="EDITING"}>This Device Camera</button>
            </div>
          </div>
          <input
            ref={searchInputRef}
            className="pos-v5h-search-input"
            value={search}
            onChange={(e)=>setSearch(e.target.value)}
            placeholder="Scan barcode, or type product name / brand / SKU..."
            autoComplete="off"
            disabled={checkoutPhase!=="EDITING"}
            aria-label="Scan barcode or search products"
          />
          <div className="pos-v5h-status-line" role="status">{message}</div>
          <button type="button" className="secondary-button wsp-mobile-bill-jump" onClick={()=>cartPanelRef.current?.scrollIntoView({block:"start",behavior:"auto"})}>View bill · {cartUnits} item{cartUnits===1?"":"s"} · {money.format(finalDue)}</button>
        </div>

        {search.trim() ? (
          <>
            <div className="pos-v5h-catalog-header">
              <div>
                <strong>Search Results</strong>
                <span>{displayProducts.length} shown</span>
              </div>
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  setSearch("");
                  searchInputRef.current?.focus();
                }}
              >
                Clear search
              </button>
            </div>

            {displayProducts.length ? (
              <div className="pos-v5h-product-grid">
                {displayProducts.map((product) => {
                  const stock = getStock(product.id);
                  const inCart = qty(product.id);

                  return (
                    <button
                      type="button"
                      key={product.id}
                      className={`pos-v5h-product-tile${stock <= 0 ? " sold-out" : ""}`}
                      disabled={stock <= 0||checkoutPhase!=="EDITING"}
                      onClick={() => {
                        if (add(product)) {
                          setSearch("");
                          searchInputRef.current?.focus();
                        }
                      }}
                    >
                      <div className="pos-v5h-product-top">
                        <ProductThumb product={product} size="md" />
                        {inCart > 0 ? (
                          <span className="pos-v5h-cart-badge">{inCart}</span>
                        ) : null}
                      </div>
                      <strong className="pos-v5h-product-name">{product.name}</strong>
                      <span className="pos-v5h-product-meta">
                        {[product.brand, product.size].filter(Boolean).join(" · ")}
                      </span>
                      <div className="pos-v5h-product-foot">
                        <strong>{money.format(product.price)}</strong>
                        <span className={stock <= product.minimumStock ? "low" : ""}>
                          {stock <= 0 ? "Out of stock" : `Stock ${stock}`}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="panel pos-v5h-empty-products">
                <strong>No matching product</strong>
                <span>Try another name, barcode, SKU or category.</span>
              </div>
            )}
          </>
        ) : (
          <details className="panel pos-v5h-customer-tools pos-quick-products-tools">
            <summary>
              <span>
                <strong>Quick Products</strong>
                <small>
                  Tap common products instead of scanning · {quickProducts.length} shown
                </small>
              </span>
              <span className="pos-v5h-summary-action">Open</span>
            </summary>

            <div className="pos-v5h-customer-body">
              <div className="pos-v5h-category-strip">
                {categoryOptions.map((category) => (
                  <button
                    type="button"
                    key={category}
                    className={
                      categoryFilter === category
                        ? "pos-v5h-category active"
                        : "pos-v5h-category"
                    }
                    onClick={() => {
                      setCategoryFilter(category);
                      setSearch("");
                      searchInputRef.current?.focus();
                    }}
                  >
                    {category === "ALL" ? "All Products" : category}
                  </button>
                ))}
              </div>

              <div className="pos-v5h-catalog-header">
                <div>
                  <strong>
                    {categoryFilter === "ALL" ? "Quick Products" : categoryFilter}
                  </strong>
                  <span>{quickProducts.length} shown</span>
                </div>
              </div>

              {quickProducts.length ? (
                <div className="pos-v5h-product-grid">
                  {quickProducts.map((product) => {
                    const stock = getStock(product.id);
                    const inCart = qty(product.id);

                    return (
                      <button
                        type="button"
                        key={product.id}
                        className={`pos-v5h-product-tile${stock <= 0 ? " sold-out" : ""}`}
                        disabled={stock <= 0||checkoutPhase!=="EDITING"}
                        onClick={() => {
                          if (add(product)) {
                            setSearch("");
                            searchInputRef.current?.focus();
                          }
                        }}
                      >
                        <div className="pos-v5h-product-top">
                          <ProductThumb product={product} size="md" />
                          {inCart > 0 ? (
                            <span className="pos-v5h-cart-badge">{inCart}</span>
                          ) : null}
                        </div>
                        <strong className="pos-v5h-product-name">{product.name}</strong>
                        <span className="pos-v5h-product-meta">
                          {[product.brand, product.size].filter(Boolean).join(" · ")}
                        </span>
                        <div className="pos-v5h-product-foot">
                          <strong>{money.format(product.price)}</strong>
                          <span className={stock <= product.minimumStock ? "low" : ""}>
                            {stock <= 0 ? "Out of stock" : `Stock ${stock}`}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="pos-v5h-empty-products">
                  <strong>No products in this category</strong>
                </div>
              )}
            </div>
          </details>
        )}

        <MobileBarcodeScanner
          open={mobileScannerOpen}
          title="Camera Scan Product on This Device"
          onClose={()=>setMobileScannerOpen(false)}
          onDetected={(code)=>{
            setMobileScannerOpen(false);
            processBarcode(code);
          }}
        />

        <CounterFloatPanel float={counterFloat}/>

        <details className="panel pos-v5h-customer-tools">
          <summary>
            <span><strong>Customer & Offers</strong><small>Optional loyalty, coupon, store credit and gift voucher</small></span>
            <span className="pos-v5h-summary-action">Open</span>
          </summary>
          <div className="pos-v5h-customer-body">
            <label>Customer
              <select value={customerId} onChange={(e)=>loadCustomerSummary(e.target.value)} disabled={!backendReachable}>
                <option value="">Walk-in customer</option>
                {customers.map((c)=><option key={c.id} value={c.id}>{c.full_name}{c.mobile?` · ${c.mobile}`:""}</option>)}
              </select>
            </label>

            {customerSummary?<div className="metric-grid two pos-v5h-customer-metrics">
              <div className="metric-card"><span>Loyalty Points</span><strong>{customerSummary.loyalty_points}</strong></div>
              <div className="metric-card"><span>Store Credit</span><strong>{money.format(customerSummary.store_credit||0)}</strong></div>
            </div>:null}

            <div className="pos-v5h-offer-grid">
              <label>Coupon / Promo<input value={couponCode} onChange={(e)=>{setCouponCode(e.target.value);clearQuote()}} placeholder="Optional"/></label>
              <label>Loyalty Points<input type="number" min="0" value={loyaltyPoints} onChange={(e)=>{setLoyaltyPoints(e.target.value);clearQuote()}} disabled={!customerId}/></label>
              <label>Store Credit<input type="number" min="0" step="0.01" value={storeCreditAmount} onChange={(e)=>{setStoreCreditAmount(e.target.value);clearQuote()}} disabled={!customerId}/></label>
              <label>Gift Voucher<input value={giftVoucherCode} onChange={(e)=>{setGiftVoucherCode(e.target.value);clearQuote()}} placeholder="Optional"/></label>
            </div>
            <button type="button" className="secondary-button" onClick={previewBenefits} disabled={!cart.length||busy||checkoutPhase!=="EDITING"||!backendReachable}>Preview Benefits</button>
          </div>
        </details>
      </section>

      <aside ref={cartPanelRef} className="panel pos-v5h-cart-panel">
        <div className="pos-v5h-cart-header">
          <div><span>CURRENT SALE</span><h3>{cart.length?`${cart.length} line${cart.length===1?"":"s"}`:"New bill"}</h3></div>
          <strong>{cartUnits} item{cartUnits===1?"":"s"}</strong>
        </div>

        <div className="pos-v5h-cart-list">
          {!cart.length?<div className="pos-v5h-cart-empty"><strong>Ready to bill</strong><span>Scan a barcode or tap a product tile.</span></div>:cart.map((item)=>{
            const changed=Math.abs(Number(item.unitPrice??item.product.price)-Number(item.product.price))>0.001;
            return <article className="pos-v5h-cart-line" key={item.product.id}>
              <div className="pos-v5h-cart-product">
                <ProductThumb product={item.product} size="sm"/>
                <div><strong>{item.product.name}</strong><span>{isQuickSnack(item.product)?"No stock tracking":item.product.size}{changed?` · Normal ${money.format(item.product.price)}`:""}</span></div>
                <button type="button" className="pos-v5h-remove" aria-label={`Remove ${item.product.name}`} onClick={()=>removeItem(item.product.id)}>×</button>
              </div>
              <div className="pos-v5h-cart-controls">
                <div className="pos-v5h-quantity">
                  <button type="button" onClick={()=>change(item.product.id,-1)}>−</button><strong>{item.quantity}</strong><button type="button" onClick={()=>change(item.product.id,1)}>+</button>
                </div>
                <label className="pos-v5h-price"><span>Sale price</span><input type="number" min="0" step="0.01" readOnly={isQuickSnack(item.product)} value={item.unitPrice} onChange={(e)=>setUnitPrice(item.product.id,e.target.value)}/></label>
                <strong className="pos-v5h-line-total">{money.format(Number(item.unitPrice??item.product.price)*item.quantity)}</strong>
              </div>
            </article>
          })}
        </div>

        <div className="pos-v5h-bill-summary">
          <div><span>Subtotal</span><strong>{money.format(subtotal)}</strong></div>
          <label className="pos-v5h-discount">
            <span>Manual Discount</span>
            <span className="pos-v5h-money-input"><b>₹</b><input type="number" min="0" max={subtotal} value={discount} onChange={(e)=>{setDiscount(e.target.value);pricingChanged()}}/></span>
          </label>
        </div>

        {needsReason?<div className="pos-v5h-override">
          <strong>Manual Override</strong><p>Choose the reason for discount or changed sale price.</p>
          <label>Standardized Reason
            <select value={reasonCodeId} onChange={(e)=>{setReasonCodeId(e.target.value);clearApproval()}}>
              <option value="">Select reason</option>
              {visibleReasons.map((r)=><option key={r.id} value={r.id}>{r.label} · {r.category.replaceAll("_"," ")}</option>)}
            </select>
          </label>
          <label>Note<input value={reasonNote} onChange={(e)=>{setReasonNote(e.target.value);clearApproval()}} placeholder="Required for Other"/></label>
        </div>:null}

        {approvalRequestId?<div className="purchase-message pos-v5h-approval">
          Approval: <strong>{approvalStatus||"PENDING"}</strong>
          <button type="button" className="secondary-button" onClick={refreshApproval}>Refresh Status</button>
        </div>:null}

        {quote?<div className="pos-v5h-benefits">
          <strong>Applied Benefits</strong>
          <div><span>Promotion</span><b>{quote.promotion_name||"None"} · {money.format(quote.promotion_discount||0)}</b></div>
          <div><span>Loyalty</span><b>{quote.loyalty_points_used||0} pts · {money.format(quote.loyalty_discount||0)}</b></div>
          <div><span>Store Credit</span><b>{money.format(quote.store_credit_used||0)}</b></div>
          <div><span>Gift Voucher</span><b>{money.format(quote.gift_voucher_used||0)}</b></div>
        </div>:null}

        {/* Always on screen: quick add, amount, payment method and Complete Sale. */}
        <div className="pos-v5h-checkout-dock">
        <QuickAddButtons
          items={quickItems}
          disabled={checkoutPhase!=="EDITING"||busy||Boolean(postSale)}
          message={snackMessage}
          onPress={addQuickButton}
        />

        <div className="pos-v5h-payment">
          <div className="pos-v5h-due"><span>AMOUNT TO COLLECT</span><strong>{money.format(finalDue)}</strong></div>
          <div className="pos-v5h-payment-methods">
            {["CASH","UPI","CARD"].map((m)=><button type="button" key={m} className={paymentMethod===m?"pos-v5h-payment-button active":"pos-v5h-payment-button"} onClick={()=>setPaymentMethod(m)}>{m}</button>)}
          </div>

          {paymentMethod!=="CASH"?<label>Payment Reference<input value={paymentReference} onChange={(e)=>setPaymentReference(e.target.value)} placeholder={`${paymentMethod} reference`}/></label>:null}

          {hasPriceOverride&&!approvalRequestId?<button type="button" className="secondary-button pos-v5h-approval-button" disabled={!cart.length||busy||checkoutPhase!=="EDITING"||!backendReachable} onClick={requestApproval}>{busy?"Working...":"Request Approval (if required)"}</button>:null}

          <button type="button" className="primary-button pos-v5h-complete" disabled={!cart.length||busy||checkoutPhase!=="EDITING"} onClick={checkout}>
            {busy?"Processing...":backendReachable?`Complete Sale · ${money.format(finalDue)}`:"Save Offline Sale"}
          </button>
        </div>
        </div>
      </aside>
    </div>
    {counterFloat.portal}
    {sakshCameraEnabled&&<CounterCameraSlot shopId={profile?.shop_id} products={active}/>}
  </div>
}
