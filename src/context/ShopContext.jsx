import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import { probeBackendConnectivity } from "../lib/connectivity";
import { useAuth } from "./AuthContext";
import { useSaaS } from "./SaaSContext";
import { listOfflineSales, queueOfflineSale, removeOfflineSale, setOfflineSaleStatus } from "../lib/offlineQueue";
import { productImageUrl, removeProductImage, uploadProductImage } from "../lib/productImages";
import { purchaseIdentityIssues } from "../lib/purchaseIdentity";
import { isQuickSnack } from "../lib/posQuickSnacks.js";
import { getTerminalId, nextTerminalSequence } from "../lib/terminalIdentity";

const ShopContext = createContext(null);
const DATA_CACHE_KEY = "wineshop_cloud_cache_v3";

const num = (v) => Number.isFinite(Number(v)) ? Number(v) : 0;

function normalizeProduct(row) {
  return {
    id: row.id, barcode: row.barcode ?? "", sku: row.sku ?? "", name: row.product_name ?? "",
    brand: row.brand ?? "", category: row.category_name ?? row.categories?.name ?? "", categoryId: row.category_id ?? null,
    subcategory: row.subcategory ?? "", sizeMl: num(row.size_ml), size: `${num(row.size_ml)} ml`,
    alcoholPercentage: row.alcohol_percentage == null ? null : num(row.alcohol_percentage),
    purchasePrice: row.purchase_price == null ? 0 : num(row.purchase_price), mrp: num(row.mrp), price: num(row.selling_price),
    minimumStock: num(row.minimum_stock), unitsPerCase: num(row.units_per_case) || 1, active: row.active !== false,
    createdAt: row.created_at, updatedAt: row.updated_at,
  };
}

function normalizeSale(row, productById) {
  const payment = (row.payments || []).find((p) => p.payment_type !== "REFUND") || row.payments?.[0] || null;
  return {
    id: row.id, invoiceNumber: row.invoice_number, createdAt: row.created_at, cashierId: row.cashier_id,
    shiftId: row.shift_id, clientSaleId: row.client_sale_id, offlineCreatedAt: row.offline_created_at,
    paymentMethod: payment?.payment_method ?? "", paymentReference: payment?.reference_number ?? "",
    subtotal: num(row.subtotal), discount: num(row.discount), grandTotal: num(row.grand_total), status: row.status,
    items: (row.sale_items || []).map((item) => ({ id: item.id, productId: item.product_id,
      productName: item.product_name_snapshot, barcode: item.barcode_snapshot, quantity: num(item.quantity),
      unitPrice: num(item.unit_price), purchasePrice: num(item.fifo_unit_cost ?? productById[item.product_id]?.purchasePrice), fifoLineCost: num(item.fifo_line_cost), lineTotal: num(item.line_total) })),
  };
}

async function loadSalesRows(profile, productById) {
  let headersQuery = supabase
    .from("sales")
    .select("id,invoice_number,subtotal,discount,grand_total,payment_status,cashier_id,status,notes,created_at,shift_id,client_sale_id,offline_created_at")
    .order("created_at", { ascending: false })
    .limit(1000);

  if (profile?.role === "CASHIER") {
    headersQuery = headersQuery.eq("cashier_id", profile.user_id);
  }

  const headersResult = await headersQuery;
  if (headersResult.error) {
    return { data: [], error: headersResult.error, warning: "", headerCount: 0 };
  }

  const headers = headersResult.data || [];
  if (!headers.length) {
    return { data: [], error: null, warning: "", headerCount: 0 };
  }

  const saleIds = headers.map((row) => row.id);
  const [itemsResult, paymentsResult] = await Promise.all([
    supabase
      .from("sale_items")
      .select("id,sale_id,product_id,product_name_snapshot,barcode_snapshot,quantity,unit_price,discount,line_total,fifo_unit_cost,fifo_line_cost")
      .in("sale_id", saleIds),
    supabase
      .from("payments")
      .select("id,sale_id,payment_method,amount,reference_number,payment_type,created_at")
      .in("sale_id", saleIds),
  ]);

  const itemsBySale = {};
  for (const item of itemsResult.data || []) {
    (itemsBySale[item.sale_id] ||= []).push(item);
  }

  const paymentsBySale = {};
  for (const payment of paymentsResult.data || []) {
    (paymentsBySale[payment.sale_id] ||= []).push(payment);
  }

  const warnings = [];
  if (itemsResult.error) warnings.push(`Sale items: ${itemsResult.error.message || itemsResult.error}`);
  if (paymentsResult.error) warnings.push(`Payments: ${paymentsResult.error.message || paymentsResult.error}`);

  return {
    data: headers.map((row) =>
      normalizeSale(
        {
          ...row,
          sale_items: itemsBySale[row.id] || [],
          payments: paymentsBySale[row.id] || [],
        },
        productById,
      ),
    ),
    error: null,
    warning: warnings.join(" · "),
    headerCount: headers.length,
  };
}

function normalizePurchase(row, productById) {
  const items = (row.purchase_items || []).map((item) => ({ id: item.id, productId: item.product_id,
    productName: productById[item.product_id]?.name ?? "Product", barcode: productById[item.product_id]?.barcode ?? "",
    purchaseUnit: item.purchase_unit, caseCount: num(item.case_count), unitsPerCase: num(item.units_per_case) || 1,
    looseBottles: num(item.loose_bottles), quantity: num(item.quantity), purchasePrice: num(item.purchase_price), lineTotal: num(item.line_total) }));
  return { id: row.id, purchaseNumber: row.purchase_number, supplierId: row.supplier_id,
    supplierName: row.supplier_name_snapshot ?? "Supplier", invoiceNumber: row.invoice_number,
    invoiceDate: row.invoice_date, createdAt: row.created_at, notes: row.notes ?? "", total: num(row.total),
    landedTotal: row.total_landed_cost == null ? num(row.total) : num(row.total_landed_cost),
    freightAmount:num(row.freight_amount),transportAmount:num(row.transport_amount),handlingAmount:num(row.handling_amount),
    loadingUnloadingAmount:num(row.loading_unloading_amount),supplierDiscountAmount:num(row.supplier_discount_amount),
    invoiceDiscountAmount:num(row.invoice_discount_amount),miscellaneousAmount:num(row.miscellaneous_amount),
    roundingAdjustment:num(row.rounding_adjustment),
    totalUnits: items.reduce((s, i) => s + i.quantity, 0), items };
}

function readCache() { try { return JSON.parse(localStorage.getItem(DATA_CACHE_KEY) || "null"); } catch { return null; } }
function writeCache(data) { try { localStorage.setItem(DATA_CACHE_KEY, JSON.stringify({ ...data, cachedAt: new Date().toISOString() })); } catch {} }

export function ShopProvider({ children }) {
  const { user, profile, access } = useAuth();
  const { isDemo, loading:saasLoading } = useSaaS();
  const cached = readCache();
  const [products, setProducts] = useState(cached?.products || []);
  const [inventory, setInventory] = useState(cached?.inventory || {});
  const [sales, setSales] = useState(cached?.sales || []);
  const [purchases, setPurchases] = useState(cached?.purchases || []);
  const [categories, setCategories] = useState(cached?.categories || []);
  const [suppliers, setSuppliers] = useState(cached?.suppliers || []);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState("");
  const [stockSyncStatus, setStockSyncStatus] = useState("IDLE");
  const canUseShop = Boolean(user && profile?.active && access?.allowed && !saasLoading && !isDemo);

  const refreshAll = useCallback(async () => {
    if (!canUseShop) return { ok: false, message: "Shop session is not active." };
    setLoadingData(true); setDataError("");
    try {
      const [categoriesResult, suppliersResult, initialProductsResult, inventoryResult, productImagesResult] = await Promise.all([
        supabase.from("categories").select("id,name,active").order("name"),
        profile?.role === "CASHIER" ? Promise.resolve({ data: [], error: null }) : supabase.from("suppliers").select("id,supplier_name,active").order("supplier_name"),
        supabase.rpc("get_products"),
        supabase.from("inventory").select("product_id,quantity,reserved_quantity"),
        supabase.rpc("get_product_images"),
      ]);
      // The old built-in "Snacks Rs10/Rs15" rows are no longer recreated here: Quick Add bills real stocked
      // products (posQuickSnacks.resolveQuickButton), and the legacy rows were switched off on 2026-12-19.
      const productsResult=initialProductsResult;
      for (const r of [categoriesResult, suppliersResult, productsResult, inventoryResult, productImagesResult]) if (r.error) throw r.error;
      const imagePathById = Object.fromEntries(
        (productImagesResult.data || []).map((row) => [row.product_id, row.image_path || ""]),
      );
      const normalizedProducts = (productsResult.data || []).map((row) => {
        const product = normalizeProduct(row);
        const imagePath = imagePathById[product.id] || "";
        return { ...product, imagePath, imageUrl: productImageUrl(imagePath) };
      });
      const productById = Object.fromEntries(normalizedProducts.map((p) => [p.id, p]));
      const stockMap = Object.fromEntries((inventoryResult.data || []).map((r) => [r.product_id, num(r.quantity)]));

      // Product Master is authoritative independently of sales/purchase history.
      setCategories(categoriesResult.data || []);
      setSuppliers(suppliersResult.data || []);
      setProducts(normalizedProducts);
      setInventory(stockMap);

      const [salesResult, purchasesResult] = await Promise.all([
        loadSalesRows(profile, productById),
        profile?.role === "CASHIER"
          ? Promise.resolve({ data: [], error: null })
          : supabase.from("purchases").select(`id,purchase_number,supplier_id,supplier_name_snapshot,invoice_number,invoice_date,subtotal,tax,total,status,notes,created_at,freight_amount,transport_amount,handling_amount,loading_unloading_amount,supplier_discount_amount,invoice_discount_amount,miscellaneous_amount,rounding_adjustment,total_landed_cost,purchase_items(id,product_id,quantity,purchase_unit,case_count,units_per_case,loose_bottles,purchase_price,line_total)`).order("created_at", { ascending: false }).limit(1000),
      ]);
      const operationalErrors = [];
      const cacheSnapshot = readCache() || {};
      const nextSales = salesResult.error ? (cacheSnapshot.sales || []) : (salesResult.data || []);
      const nextPurchases = purchasesResult.error
        ? (cacheSnapshot.purchases || [])
        : (purchasesResult.data || []).map((r) => normalizePurchase(r, productById));

      if (salesResult.error) {
        operationalErrors.push(`Sales headers: ${salesResult.error.message || salesResult.error}`);
      } else {
        setSales(nextSales);
        if (salesResult.warning) operationalErrors.push(salesResult.warning);
      }

      if (purchasesResult.error) operationalErrors.push(`Purchases: ${purchasesResult.error.message || purchasesResult.error}`);
      else setPurchases(nextPurchases);

      writeCache({ products: normalizedProducts, inventory: stockMap, sales: nextSales, purchases: nextPurchases, categories: categoriesResult.data || [], suppliers: suppliersResult.data || [] });

      if (operationalErrors.length) {
        const message = `Core shop data refreshed. ${operationalErrors.join(" · ")}`;
        setDataError(message);
        return { ok: true, partial: true, message, salesOk: !salesResult.error, salesHeaderCount: Number(salesResult.headerCount || nextSales.length || 0), purchasesOk: !purchasesResult.error };
      }
      return { ok: true, salesOk: true, salesHeaderCount: Number(salesResult.headerCount || nextSales.length || 0), purchasesOk: true };
    } catch (error) {
      const message = error?.message || String(error); setDataError(message);
      const c = readCache();
      const connectivity=await probeBackendConnectivity({timeoutMs:2500});
      if (!connectivity.reachable && c) return { ok: true, offline: true, message: "Using cached offline data." };
      return { ok: false, message };
    } finally { setLoadingData(false); }
  }, [canUseShop, profile?.role, profile?.user_id]);

  useEffect(() => { refreshAll(); }, [refreshAll]);
  useEffect(() => { const fn = () => refreshAll(); window.addEventListener("online", fn); return () => window.removeEventListener("online", fn); }, [refreshAll]);

  useEffect(() => {
    if (!canUseShop || !profile?.shop_id || !user?.id) {
      setStockSyncStatus(isDemo ? "DEMO" : "IDLE");
      return undefined;
    }
    setStockSyncStatus("CONNECTING");
    const channel = supabase
      .channel(`wsp-inventory-${profile.shop_id}-${user.id}`)
      .on(
        "postgres_changes",
        {
          event:"*",
          schema:"public",
          table:"inventory",
          filter:`shop_id=eq.${profile.shop_id}`,
        },
        (payload) => {
          if (payload.eventType === "DELETE") {
            void refreshAll();
            return;
          }
          const row = payload.new;
          if (!row?.product_id) return;
          setInventory((current) => {
            const next = { ...current, [row.product_id]:num(row.quantity) };
            const cachedNow = readCache();
            if (cachedNow) writeCache({ ...cachedNow, inventory:next });
            return next;
          });
        },
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") setStockSyncStatus("LIVE");
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") setStockSyncStatus("DEGRADED");
        else if (status === "CLOSED") setStockSyncStatus("IDLE");
      });

    return () => {
      setStockSyncStatus("IDLE");
      void supabase.removeChannel(channel);
    };
  }, [canUseShop, profile?.shop_id, user?.id, isDemo, refreshAll]);

  const getStock = (id) => num(inventory[id]);

  async function ensureCategory(name) {
    const categoryName = String(name || "").trim(); if (!categoryName) return null;
    const existing = categories.find((c) => c.name.toLowerCase() === categoryName.toLowerCase()); if (existing) return existing.id;
    const { data, error } = await supabase.from("categories").insert({ shop_id: profile.shop_id, name: categoryName, active: true }).select("id,name,active").single();
    if (error) throw error; setCategories((c) => [...c, data]); return data.id;
  }

  function validateProduct(d) {
    const v = { barcode:String(d.barcode||"").trim(),name:String(d.name||"").trim(),brand:String(d.brand||"").trim(),category:String(d.category||"").trim(),subcategory:String(d.subcategory||"").trim(),sizeMl:Number(d.sizeMl),alcoholPercentage:d.alcoholPercentage===""?null:Number(d.alcoholPercentage),purchasePrice:Number(d.purchasePrice),mrp:Number(d.mrp),price:Number(d.price),minimumStock:Number(d.minimumStock),unitsPerCase:Number(d.unitsPerCase) };
    for (const [key,label] of [["barcode","Barcode"],["name","Product name"],["brand","Brand"],["category","Category"]]) if (!v[key]) return { ok:false,message:`${label} is required.` };
    if (!Number.isInteger(v.sizeMl)||v.sizeMl<=0) return {ok:false,message:"Bottle size is invalid."};
    if (![v.purchasePrice,v.mrp,v.price].every((x)=>Number.isFinite(x)&&x>=0)) return {ok:false,message:"Price values are invalid."};
    if (!Number.isInteger(v.minimumStock)||v.minimumStock<0||!Number.isInteger(v.unitsPerCase)||v.unitsPerCase<=0) return {ok:false,message:"Stock settings are invalid."};
    return {ok:true,value:v};
  }

  async function addProduct(data) {
    try {
      const check=validateProduct(data); if(!check.ok)return check;
      const v=check.value; const categoryId=await ensureCategory(v.category);
      const {data:id,error}=await supabase.rpc("create_new_product",{p_barcode:v.barcode,p_sku:"AUTO",p_product_name:v.name,p_brand:v.brand,p_category_id:categoryId,p_subcategory:v.subcategory||null,p_size_ml:v.sizeMl,p_alcohol_percentage:v.alcoholPercentage,p_purchase_price:v.purchasePrice,p_mrp:v.mrp,p_selling_price:v.price,p_minimum_stock:v.minimumStock,p_units_per_case:v.unitsPerCase,p_opening_stock:0});
      if(error)throw error;

      let imageWarning="";
      if(data.imageFile){
        try{
          await uploadProductImage({shopId:profile.shop_id,productId:id,file:data.imageFile});
        }catch(imageError){
          imageWarning=` Product was created, but image upload failed: ${imageError.message||String(imageError)}`;
        }
      }

      await refreshAll();
      return {ok:true,productId:id,message:`${v.name} created successfully.${imageWarning}`,imageWarning:Boolean(imageWarning)};
    } catch(e){return {ok:false,message:e.message||String(e)}}
  }

  async function updateProduct(id,data) {
    try {
      const check=validateProduct(data); if(!check.ok)return check;
      const v=check.value; const categoryId=await ensureCategory(v.category);
      const {error}=await supabase.rpc("update_product_details",{p_product_id:id,p_barcode:v.barcode,p_sku:data.sku,p_product_name:v.name,p_brand:v.brand,p_category_id:categoryId,p_subcategory:v.subcategory||"",p_size_ml:v.sizeMl,p_alcohol_percentage:v.alcoholPercentage,p_purchase_price:v.purchasePrice,p_mrp:v.mrp,p_selling_price:v.price,p_minimum_stock:v.minimumStock,p_units_per_case:v.unitsPerCase});
      if(error)throw error;

      let imageError=null;
      try{
        if(data.removeImage && data.imagePath){
          await removeProductImage(id,data.imagePath);
        }else if(data.imageFile){
          await uploadProductImage({shopId:profile.shop_id,productId:id,file:data.imageFile,previousPath:data.imagePath||""});
        }
      }catch(errorDuringImage){imageError=errorDuringImage;}

      await refreshAll();
      if(imageError){
        return {ok:false,message:`Product details were saved, but image update failed: ${imageError.message||String(imageError)}`};
      }
      return {ok:true,message:`${v.name} updated successfully.`};
    }catch(e){return {ok:false,message:e.message||String(e)}}
  }
  async function setProductStatus(id,active){try{const {error}=await supabase.rpc("set_product_active",{p_product_id:id,p_active:active});if(error)throw error;await refreshAll();return{ok:true,message:active?"Product activated.":"Product deactivated."}}catch(e){return{ok:false,message:e.message||String(e)}}}
  const deactivateProduct=(id)=>setProductStatus(id,false); const activateProduct=(id)=>setProductStatus(id,true);

  async function completeSale(cart,paymentMethod,{
    checkoutId=null,
    discount=0,
    paymentReference="",
    reasonCodeId=null,
    reasonNote="",
    overrideRequestId=null,
    customerId=null,
    couponCode="",
    loyaltyPoints=0,
    storeCreditAmount=0,
    giftVoucherCode="",
    retryingUnknown=false
  }={}) {
    const clientSaleId=checkoutId||crypto.randomUUID();
    const terminalId=getTerminalId();
    const clientSequence=nextTerminalSequence();
    const items=cart.map((i)=>({
      product_id:i.product.id,
      quantity:Number(i.quantity),
      unit_price:Number(i.unitPrice ?? i.product.price)
    }));
    const hasPriceOverride=cart.some((i)=>Math.abs(Number(i.unitPrice ?? i.product.price)-Number(i.product.price))>0.001);
    const hasCommercial=
      String(couponCode||"").trim()||
      Number(loyaltyPoints||0)>0||
      Number(storeCreditAmount||0)>0||
      String(giftVoucherCode||"").trim();

    const connectivity=await probeBackendConnectivity().catch(()=>({reachable:false}));

    if(!connectivity.reachable){
      // The first attempt may already be a sale, so never queue or release this bill.
      if(retryingUnknown){
        return{ok:false,unknown:true,checkoutId:clientSaleId,message:"Connection dropped during the retry. Do not repeat payment. Retry the same checkout when the connection is back."};
      }
      if(Number(discount||0)>0||hasPriceOverride||hasCommercial){
        return{ok:false,definitive:true,message:"Discounts, price overrides, loyalty, coupons and vouchers require an online authorization check."};
      }

      const payload={
        clientSaleId,
        terminalId,
        clientSequence,
        offlineCreatedAt:new Date().toISOString(),
        items:items.map(({product_id,quantity,unit_price})=>({product_id,quantity,unit_price})),
        paymentMethod,
        discount:0,
        paymentReference:String(paymentReference||"").trim()||null,
        cartSnapshot:cart.map((i)=>({
          product:{id:i.product.id,name:i.product.name,barcode:i.product.barcode,price:i.product.price},
          quantity:Number(i.quantity),
          unitPrice:Number(i.unitPrice ?? i.product.price)
        }))
      };

      try{
        await queueOfflineSale(payload);
        setInventory((current)=>{
          const next={...current};
          for(const item of cart)if(!isQuickSnack(item.product))next[item.product.id]=Math.max(0,num(next[item.product.id])-Number(item.quantity));
          return next;
        });
        const subtotal=cart.reduce((sum,i)=>sum+Number(i.unitPrice ?? i.product.price)*Number(i.quantity),0);
        const offlineSale={
          id:`offline-${clientSaleId}`,
          invoiceNumber:`OFFLINE-${clientSaleId.slice(0,8).toUpperCase()}`,
          createdAt:payload.offlineCreatedAt,
          paymentMethod,paymentReference,
          subtotal,discount:0,grandTotal:subtotal,status:"OFFLINE_PENDING",
          items:cart.map((i)=>({
            productId:i.product.id,productName:i.product.name,barcode:i.product.barcode,
            quantity:i.quantity,unitPrice:Number(i.unitPrice ?? i.product.price),
            lineTotal:Number(i.unitPrice ?? i.product.price)*i.quantity
          }))
        };
        setSales((rows)=>[offlineSale,...rows]);
        return{ok:true,offline:true,checkoutId:clientSaleId,sale:offlineSale,message:"Sale saved securely offline with frozen price/quantity economics. Sync when the backend is reachable."};
      }catch(e){
        return{ok:false,definitive:true,message:`Sale was NOT saved on this device. The bill is still open; try again. (${e.message||String(e)})`};
      }
    }

    const rpcParams={
      p_checkout_id:clientSaleId,
      p_terminal_id:terminalId,
      p_client_sequence:clientSequence,
      p_items:items,
      p_payment_method:paymentMethod,
      p_discount:Number(discount||0),
      p_payment_reference:String(paymentReference||"").trim()||null,
      p_reason_code_id:reasonCodeId||null,
      p_reason_note:String(reasonNote||"").trim()||null,
      p_override_request_id:overrideRequestId||null,
      p_customer_id:customerId||null,
      p_coupon_code:String(couponCode||"").trim()||null,
      p_loyalty_points_to_redeem:Number(loyaltyPoints||0),
      p_store_credit_amount:Number(storeCreditAmount||0),
      p_gift_voucher_code:String(giftVoucherCode||"").trim()||null
    };

    async function resolveCheckout(){
      const{data,error}=await supabase.rpc("resolve_checkout_v2",{
        p_checkout_id:clientSaleId,
        p_terminal_id:terminalId
      });
      if(error)return null;
      return data||null;
    }

    async function markUnknown(message){
      try{
        await supabase.rpc("mark_checkout_unknown_v1",{
          p_checkout_id:clientSaleId,
          p_terminal_id:terminalId,
          p_message:message||"Client could not establish transaction outcome."
        });
      }catch{
        // Local UNKNOWN remains authoritative for the browser until server resolution succeeds.
      }
    }

    try{
      const{data,error}=await supabase.rpc("complete_sale_safe_v2",rpcParams);

      if(error){
        const message=error.message||String(error);
        const missing=error.code==="PGRST202"||error.code==="42883"||
          /complete_sale_safe_v2|could not find the function|does not exist/i.test(message);
        if(missing){
          return{ok:false,definitive:true,backendRequired:true,checkoutId:clientSaleId,message:"Terminal-aware safe checkout backend is not active. Billing is blocked."};
        }

        const resolution=await resolveCheckout();
        if(resolution?.status==="CONFIRMED"&&resolution?.sale_id){
          void refreshAll();
          return{ok:true,recovered:true,checkoutId:clientSaleId,sale:{id:resolution.sale_id}};
        }
        if(resolution?.status==="FAILED"){
          return{ok:false,definitive:true,checkoutId:clientSaleId,message:resolution.message||message};
        }

        await markUnknown(message);
        return{
          ok:false,
          unknown:true,
          checkoutId:clientSaleId,
          message:"Transaction status is unknown. Do not repeat payment. Retry the same checkout ID when the backend is reachable."
        };
      }

      if(!data?.ok){
        return{
          ok:false,
          definitive:true,
          checkoutId:clientSaleId,
          message:data?.message||"Checkout was rejected before a sale was committed."
        };
      }

      void refreshAll();
      return{
        ok:true,
        checkoutId:clientSaleId,
        reused:Boolean(data.reused),
        sale:{id:data.sale_id}
      };
    }catch(e){
      const resolution=await resolveCheckout().catch(()=>null);
      if(resolution?.status==="CONFIRMED"&&resolution?.sale_id){
        void refreshAll();
        return{ok:true,recovered:true,checkoutId:clientSaleId,sale:{id:resolution.sale_id}};
      }
      if(resolution?.status==="FAILED"){
        return{ok:false,definitive:true,checkoutId:clientSaleId,message:resolution.message||e.message||String(e)};
      }

      await markUnknown(e?.message||String(e));
      return{
        ok:false,
        unknown:true,
        checkoutId:clientSaleId,
        message:"Transaction status is unknown. Do not repeat payment. Retry the same checkout ID when the backend is reachable."
      };
    }
  }

  async function syncOfflineSales() {
    const connectivity=await probeBackendConnectivity().catch(()=>({reachable:false}));
    if(!connectivity.reachable)return{ok:false,message:"WineShopPOS backend is not reachable."};

    const rows=await listOfflineSales();
    let synced=0,conflicts=0;

    for(const row of rows.filter((r)=>r.status==="PENDING"||r.status==="CONFLICT")){
      if(!row.payload){
        await setOfflineSaleStatus(row.id,"CONFLICT","Unable to decrypt local sale");
        conflicts++;
        continue;
      }

      const p=row.payload;
      const terminalId=p.terminalId||getTerminalId();
      const clientSequence=Number.isSafeInteger(Number(p.clientSequence))
        ?Number(p.clientSequence)
        :nextTerminalSequence();

      const{data,error}=await supabase.rpc("sync_offline_sale_v2",{
        p_terminal_id:terminalId,
        p_client_sequence:clientSequence,
        p_client_sale_id:p.clientSaleId,
        p_offline_created_at:p.offlineCreatedAt,
        p_items:p.items,
        p_payment_method:p.paymentMethod,
        p_discount:p.discount,
        p_payment_reference:p.paymentReference
      });

      if(error){
        await setOfflineSaleStatus(row.id,"CONFLICT",error.message);
        conflicts++;
      }else{
        await removeOfflineSale(row.id);
        synced++;
        if(data?.reconciliation_required){
          conflicts++;
        }
      }
    }

    await refreshAll();
    return{
      ok:conflicts===0,
      synced,
      conflicts,
      message:conflicts
        ?`Synced ${synced}; ${conflicts} sale(s) need reconciliation review.`
        :`Synced ${synced}; conflicts 0.`
    };
  }

  async function receiveStock({ingestionId=null,supplierName,invoiceNumber,invoiceDate,items,notes="",charges={}}){
    try{
      const supplier=String(supplierName||"").trim();
      if(!supplier)return{ok:false,message:"Supplier name is required."};
      if(!items?.length)return{ok:false,message:"Add at least one resolved or prepared product."};

      for(const row of items){
        const hasExisting=Boolean(row.productId);
        const hasPending=Boolean(row.pendingProduct);
        if(hasExisting===hasPending){
          return{ok:false,message:"Every purchase line must have exactly one existing Product Master or one prepared new product."};
        }

        const product=hasExisting
          ?products.find((candidate)=>candidate.id===row.productId)
          :{
             id:`PENDING:${row.lineKey||crypto.randomUUID()}`,
             name:String(row.pendingProduct?.productName||row.productName||row.sourceDescription||"Pending Product"),
             brand:String(row.pendingProduct?.brand||""),
             sizeMl:Number(row.pendingProduct?.sizeMl||row.sizeMl||0),
             barcode:String(row.pendingProduct?.barcode||row.scannedBarcode||""),
             subcategory:String(row.pendingProduct?.subcategory||""),
             packageType:String(row.pendingProduct?.packageType||""),
             mrp:Number(row.pendingProduct?.mrp||row.mrp||0),
             unitsPerCase:Number(row.pendingProduct?.unitsPerCase||row.unitsPerCase||0),
             pending:true
           };

        const issues=purchaseIdentityIssues(row,product);
        if(issues.length)return{ok:false,message:`Purchase identity check failed: ${issues[0]}`};
      }

      const payload=items.map((i)=>({
        product_id:i.productId||null,
        pending_product:i.pendingProduct?{
          product_name:String(i.pendingProduct.productName||i.productName||i.sourceDescription||"").trim(),
          brand:String(i.pendingProduct.brand||"").trim()||null,
          category_id:i.pendingProduct.categoryId||null,
          subcategory:String(i.pendingProduct.subcategory||"").trim()||null,
          size_ml:Number(i.pendingProduct.sizeMl||i.sizeMl||0),
          barcode:String(i.pendingProduct.barcode||i.scannedBarcode||"").trim()||null,
          mrp:Number(i.pendingProduct.mrp||i.mrp||0),
          selling_price:Number(i.pendingProduct.sellingPrice||0),
          minimum_stock:Number(i.pendingProduct.minimumStock??5),
          units_per_case:Number(i.pendingProduct.unitsPerCase||i.unitsPerCase||1)
        }:null,
        source_description:String(i.sourceDescription||"").trim()||null,
        invoice_size_ml:Number(i.invoiceSizeMl||0)||null,
        scanned_barcode:String(i.scannedBarcode||"").trim()||null,
        case_count:Number(i.caseCount||0),
        units_per_case:Number(i.unitsPerCase||1),
        loose_bottles:Number(i.looseBottles||0),
        quantity:Number(i.quantity),
        rate_per_case:Number(i.ratePerCase||0),
        purchase_price:Number(i.purchasePrice),
        mrp:Number(i.mrp||0),
        line_amount:Number(i.lineAmount||0),
        batch_number:String(i.batchNumber||"").trim()||null,
        expiry_date:String(i.expiryDate||"").trim()||null
      }));

      for(const i of payload){
        const finalQty=i.case_count*i.units_per_case+i.loose_bottles;
        if(!Number.isInteger(i.quantity)||i.quantity<=0||finalQty!==i.quantity)
          return{ok:false,message:"Final bottle quantity must equal Cases × Bottles/Case + Loose Bottles."};
      }

      const requestedInvoiceRef=String(invoiceNumber||"").trim();
      const effectiveInvoiceRef=requestedInvoiceRef||`AUTO-${String(invoiceDate||new Date().toISOString().slice(0,10)).replaceAll("-","")}-${crypto.randomUUID().slice(0,8).toUpperCase()}`;

      const rpcName=ingestionId?"receive_ocr_purchase_v1":"receive_purchase_v3";
      const rpcArgs={
        p_supplier_name:supplier,
        p_invoice_number:effectiveInvoiceRef,
        p_invoice_date:invoiceDate||new Date().toISOString().slice(0,10),
        p_items:payload,
        p_notes:notes||null,
        p_freight_amount:Number(charges.freightAmount||0),
        p_transport_amount:Number(charges.transportAmount||0),
        p_handling_amount:Number(charges.handlingAmount||0),
        p_loading_unloading_amount:Number(charges.loadingUnloadingAmount||0),
        p_supplier_discount_amount:Number(charges.supplierDiscountAmount||0),
        p_invoice_discount_amount:Number(charges.invoiceDiscountAmount||0),
        p_miscellaneous_amount:Number(charges.miscellaneousAmount||0),
        p_rounding_adjustment:Number(charges.roundingAdjustment||0),
        ...(ingestionId?{p_ingestion_id:ingestionId}:{})
      };
      const{data,error}=await supabase.rpc(rpcName,rpcArgs);

      if(error){
        const missing=error.code==="PGRST202"||error.code==="42883"||
          /receive_purchase_v3|receive_ocr_purchase_v1|could not find the function|does not exist/i.test(error.message||"");
        if(missing)return{ok:false,message:"Atomic Purchase V3 database migration is not active yet. No Product Master, barcode, purchase or inventory change was committed."};
        throw error;
      }

      await refreshAll();
      return{
        ok:true,
        purchaseId:data,
        ingestionLinked:Boolean(ingestionId),
        invoiceReference:effectiveInvoiceRef,
        message:requestedInvoiceRef
          ?"Stock received atomically. Prepared products/barcodes were committed with the receipt."
          :`Stock received atomically. WineShopPOS assigned reference ${effectiveInvoiceRef}.`
      };
    }catch(e){return{ok:false,message:e.message||String(e)}}
  }
  async function adjustStock({productId,adjustmentType,quantityChange,reason,notes=""}){try{const{data,error}=await supabase.rpc("adjust_stock",{p_product_id:productId,p_adjustment_type:adjustmentType,p_quantity_change:Number(quantityChange),p_reason:String(reason||"").trim(),p_notes:notes||null});if(error)throw error;await refreshAll();return{ok:true,quantity:data,message:"Stock adjusted."}}catch(e){return{ok:false,message:e.message||String(e)}}}
  function createBackup(){return{meta:{app:"WineShopPOS",mode:"SUPABASE_CLOUD",exportedAt:new Date().toISOString()},data:{products,inventory,sales,purchases}}}
  const regularProducts=useMemo(()=>products.filter(p=>!isQuickSnack(p)),[products]);
  const quickSnackProducts=useMemo(()=>products.filter(isQuickSnack),[products]);
  const lowStockProducts=useMemo(()=>regularProducts.filter((p)=>p.active&&getStock(p.id)<=p.minimumStock),[regularProducts,inventory]);

  return <ShopContext.Provider value={{products:regularProducts,quickSnackProducts,inventory,sales,purchases,categories,suppliers,loadingData,dataError,stockSyncStatus,lowStockProducts,getStock,refreshAll,addProduct,updateProduct,deactivateProduct,activateProduct,completeSale,receiveStock,adjustStock,createBackup,syncOfflineSales}}>{children}</ShopContext.Provider>;
}

export function useShop(){const c=useContext(ShopContext);if(!c)throw new Error("useShop must be used inside ShopProvider");return c;}
