import { Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import EnvironmentBadge from "./components/EnvironmentBadge";
import ModuleLayout from "./components/ModuleLayout";
import RequireAuth from "./components/RequireAuth";
import RequireRole from "./components/RequireRole";
import HomeRedirect from "./components/HomeRedirect";
import SaaSAccessBoundary from "./components/SaaSAccessBoundary";
import RequirePlatformAdmin from "./components/RequirePlatformAdmin";
import LegalNoticeBoundary from "./components/LegalNoticeBoundary";
import LunaAiSetup from "./components/LunaAiSetup";
import { MODULE_TABS } from "./config/navigation";
import Login from "./pages/Login";
import { lazyPage } from "./lib/lazyPage";

// Pages load on first open (Login stays in the main bundle for a fast first screen).
const DemoWorkspace = lazyPage(() => import("./pages/DemoWorkspace"));
const PlatformAdmin = lazyPage(() => import("./pages/PlatformAdmin"));
const PlatformInfraCosts = lazyPage(() => import("./pages/PlatformInfraCosts"));
const UpdatePassword = lazyPage(() => import("./pages/UpdatePassword"));
const POS = lazyPage(() => import("./pages/POS"));
const Sales = lazyPage(() => import("./pages/Sales"));
const SaleDetails = lazyPage(() => import("./pages/SaleDetails"));
const Returns = lazyPage(() => import("./pages/Returns"));
const Shifts = lazyPage(() => import("./pages/Shifts"));
const ScannerSettings = lazyPage(() => import("./pages/ScannerSettings"));
const Products = lazyPage(() => import("./pages/Products"));
const AddProduct = lazyPage(() => import("./pages/AddProduct"));
const BulkProductImport = lazyPage(() => import("./pages/BulkProductImport"));
const ShopImport = lazyPage(() => import("./pages/ShopImport"));
const EditProduct = lazyPage(() => import("./pages/EditProduct"));
const BarcodeLabels = lazyPage(() => import("./pages/BarcodeLabels"));
const Purchases = lazyPage(() => import("./pages/Purchases"));
const PurchasePlanner = lazyPage(() => import("./pages/PurchasePlanner"));
const PurchaseDetails = lazyPage(() => import("./pages/PurchaseDetails"));
const AutomationHub = lazyPage(() => import("./pages/AutomationHub"));
const InvoiceInbox = lazyPage(() => import("./pages/InvoiceInbox"));
const Procurement = lazyPage(() => import("./pages/Procurement"));
const Suppliers = lazyPage(() => import("./pages/Suppliers"));
const PurchaseIntelligence = lazyPage(() => import("./pages/PurchaseIntelligence"));
const Inventory = lazyPage(() => import("./pages/Inventory"));
const StockCount = lazyPage(() => import("./pages/StockCount"));
const Transfers = lazyPage(() => import("./pages/Transfers"));
const InventoryIntelligence = lazyPage(() => import("./pages/InventoryIntelligence"));
const InventoryAgeing = lazyPage(() => import("./pages/InventoryAgeing"));
const Expenses = lazyPage(() => import("./pages/Expenses"));
const Approvals = lazyPage(() => import("./pages/Approvals"));
const CustomerCredit = lazyPage(() => import("./pages/CustomerCredit"));
const OfflineQueue = lazyPage(() => import("./pages/OfflineQueue"));
const OwnerCenter = lazyPage(() => import("./pages/OwnerCenter"));
const OwnerProfit = lazyPage(() => import("./pages/OwnerProfit"));
const OwnerInvoiceProfit = lazyPage(() => import("./pages/OwnerInvoiceProfit"));
const OwnerPayroll = lazyPage(() => import("./pages/OwnerPayroll"));
const ExciseRegister = lazyPage(() => import("./pages/ExciseRegister"));
const OwnerStaff = lazyPage(() => import("./pages/OwnerStaff"));
const OwnerExceptions = lazyPage(() => import("./pages/OwnerExceptions"));
const Recommendations = lazyPage(() => import("./pages/Recommendations"));
const OwnerWhatsApp = lazyPage(() => import("./pages/OwnerWhatsApp"));
const OwnerTelegram = lazyPage(() => import("./pages/OwnerTelegram"));
const OwnerAI = lazyPage(() => import("./pages/OwnerAI"));
const sakshEnabled = import.meta.env.VITE_SAKSH_ENABLED === "true";
const ReportsConsolidated = lazyPage(() => import("./pages/ReportsConsolidated"));
const BusinessDayClose = lazyPage(() => import("./pages/BusinessDayClose"));
const Compliance = lazyPage(() => import("./pages/Compliance"));
const Users = lazyPage(() => import("./pages/Users"));
const AccessControl = lazyPage(() => import("./pages/AccessControl"));
const HardwareSetup = lazyPage(() => import("./pages/HardwareSetup"));
const VisionCameras = lazyPage(() => import("./pages/VisionCameras"));
const VisionCameraWall = lazyPage(() => import("./pages/VisionCameraWall"));
const VisionCounterRecordings = lazyPage(() => import("./pages/VisionCounterRecordings"));
const VisionProductPhotos = lazyPage(() => import("./pages/VisionProductPhotos"));
const CounterMicTest = lazyPage(() => import("./pages/CounterMicTest"));
const PrinterSettings = lazyPage(() => import("./pages/PrinterSettings"));
const BackupRecovery = lazyPage(() => import("./pages/BackupRecovery"));
const Settings = lazyPage(() => import("./pages/Settings"));
const Audit = lazyPage(() => import("./pages/Audit"));
const Account = lazyPage(() => import("./pages/Account"));
const ProductCleanup = lazyPage(() => import("./pages/ProductCleanup"));
const PhoneScannerRemote = lazyPage(() => import("./pages/PhoneScannerRemote"));
const PhoneScannerSetup = lazyPage(() => import("./pages/PhoneScannerSetup"));


function module(title, subtitle, tabs) {
  return <ModuleLayout title={title} subtitle={subtitle} tabs={tabs}/>;
}

export default function App() {
  return <><EnvironmentBadge/><Suspense fallback={<div className="page-loading" role="status">Loading…</div>}><Routes>
    <Route path="/login" element={<Login/>}/>
    <Route path="/update-password" element={<UpdatePassword/>}/>
    <Route path="/phone-scanner" element={<PhoneScannerRemote/>}/>

    <Route element={<RequireAuth/>}>
      <Route element={<SaaSAccessBoundary/>}>
        <Route path="demo" element={<DemoWorkspace/>}/>
        <Route element={<RequirePlatformAdmin/>}><Route path="platform-admin" element={<PlatformAdmin/>}/><Route path="platform-admin/infra-costs" element={<PlatformInfraCosts/>}/></Route>
        <Route element={<LegalNoticeBoundary/>}>
        <Route element={<LunaAiSetup/>}>
        <Route element={<Layout/>}>
        <Route index element={<HomeRedirect/>}/>
        <Route path="account" element={<Account/>}/>
        {sakshEnabled&&<Route element={<RequireRole roles={["ADMIN"]}/>}><Route path="saksh" element={null}/></Route>}
        <Route path="help" element={<Navigate to="/account?tab=about" replace/>}/>

        <Route path="pos" element={module("Sell", "Everything at the counter: bills, returns, cashier shift, customer credit and counter devices.", MODULE_TABS.pos)}>
          <Route index element={<POS/>}/>
          <Route path="sales" element={<Sales/>}/>
          <Route path="returns" element={<Returns/>}/>
          <Route path="shifts" element={<Shifts/>}/>
          <Route path="offline" element={<OfflineQueue/>}/>
          <Route path="phone-scanner" element={<PhoneScannerSetup/>}/>
          <Route element={<RequireRole roles={["ADMIN","MANAGER"]}/>}>
            <Route path="customers" element={<CustomerCredit/>}/>
          </Route>
        </Route>

        {/* Current POS/Sales code already navigates to /sales/:id. Keep it stable. */}
        <Route path="sales/:id" element={<SaleDetails/>}/>

        <Route element={<RequireRole roles={["ADMIN","MANAGER"]}/>}> 
          <Route path="products" element={module("Products", "Your product catalogue: names, prices and barcodes. Nothing here changes stock; bottles arrive only through Stock In.", MODULE_TABS.products)}>
            <Route index element={<Products/>}/>
            <Route path="new" element={<AddProduct/>}/>
            <Route path="import" element={<ShopImport/>}/>
            <Route path="bulk-import" element={<BulkProductImport/>}/>
            <Route path=":id/edit" element={<EditProduct/>}/>
            <Route path="labels" element={<BarcodeLabels/>}/>
          </Route>

          <Route path="purchasing" element={module("Stock In", "The only way bottles arrive: receive supplier invoices, decide what to order and manage suppliers.", MODULE_TABS.purchasing)}>
            <Route index element={<Navigate to="receive" replace/>}/>
            <Route path="receive" element={<Purchases/>}/>
            <Route path="receipts/:id" element={<PurchaseDetails/>}/>
            <Route path="ocr" element={<AutomationHub/>}/>
            <Route path="invoices" element={<InvoiceInbox/>}/>
            <Route path="suppliers" element={<Suppliers/>}/>
            <Route path="procurement" element={<Procurement/>}/>
            <Route path="intelligence" element={<Navigate to="/reports/supplier-trends" replace/>}/>
            <Route path="planner" element={<PurchasePlanner/>}/>
          </Route>

          <Route path="inventory" element={module("Stock", "What is on the shelf now: current stock, physical count, damage or missing bottles, and transfers.", MODULE_TABS.inventory)}>
            <Route index element={<Inventory/>}/>
            <Route path="count" element={<StockCount/>}/>
            <Route path="transfers" element={<Transfers/>}/>
            <Route path="intelligence" element={<Navigate to="/reports/stock-health" replace/>}/>
            <Route path="ageing" element={<Navigate to="/reports/stock-ageing" replace/>}/>
          </Route>
        </Route>

        {/* Old Operations counter pages now live under Sell; keep old links working for every role. */}
        <Route path="operations/shifts" element={<Navigate to="/pos/shifts" replace/>}/>
        <Route path="operations/offline" element={<Navigate to="/pos/offline" replace/>}/>
        <Route path="operations/phone-scanner" element={<Navigate to="/pos/phone-scanner" replace/>}/>
        <Route path="operations/customers" element={<Navigate to="/pos/customers" replace/>}/>
        <Route element={<RequireRole roles={["ADMIN","MANAGER"]}/>}>
          <Route path="operations" element={module("Day & Staff", "Back-office work: daily closing, expenses, approvals, staff and payroll.", MODULE_TABS.operations)}>
            <Route index element={<Navigate to="daily-closing" replace/>}/>
            <Route path="daily-closing" element={<BusinessDayClose/>}/>
            <Route path="expenses" element={<Expenses/>}/>
            <Route path="approvals" element={<Approvals/>}/>
            <Route element={<RequireRole roles={["ADMIN"]}/>}>
              <Route path="staff" element={<OwnerStaff/>}/>
              <Route path="payroll" element={<OwnerPayroll/>}/>
            </Route>
          </Route>
        </Route>

        <Route element={<RequireRole roles={["ADMIN"]}/>}> 
          <Route path="owner" element={module("Owner Center", "For the owner: how the shop is doing, profit, losses, advice and updates sent to you.", MODULE_TABS.owner)}>
            <Route index element={<OwnerCenter/>}/>
            <Route path="recommendations" element={<Recommendations/>}/>
            <Route path="share" element={<OwnerWhatsApp/>}/>
            <Route path="telegram" element={<OwnerTelegram/>}/>
            <Route path="profit" element={<OwnerProfit/>}/>
            <Route path="invoice-profit" element={<OwnerInvoiceProfit/>}/>
            <Route path="payroll" element={<Navigate to="/operations/payroll" replace/>}/>
            <Route path="staff" element={<Navigate to="/operations/staff" replace/>}/>
            <Route path="exceptions" element={<OwnerExceptions/>}/>
            <Route path="ask" element={<OwnerAI/>}/>
          </Route>
        </Route>

        <Route element={<RequireRole roles={["ADMIN","MANAGER"]}/>}> 
          <Route path="reports" element={module("Reports & Insights", "All reports and analysis in one place: downloads, excise register, stock health, old stock and supplier cost trends.", MODULE_TABS.reports)}>
            <Route index element={<ReportsConsolidated/>}/>
            <Route path="compliance" element={<Compliance/>}/>
            <Route path="excise-register" element={<ExciseRegister/>}/>
            <Route path="stock-health" element={<InventoryIntelligence/>}/>
            <Route path="stock-ageing" element={<InventoryAgeing/>}/>
            <Route path="supplier-trends" element={<PurchaseIntelligence/>}/>
          </Route>
        </Route>

        <Route element={<RequireRole roles={["ADMIN"]}/>}> 
          <Route path="admin" element={module("Settings", "Shop details, staff logins and permissions, devices, backups and clean-up.", MODULE_TABS.admin)}>
            <Route index element={<Navigate to="settings" replace/>}/>
            <Route path="users" element={<Users/>}/>
            <Route path="access" element={<AccessControl/>}/>
            <Route path="hardware" element={<HardwareSetup/>}/>
            <Route path="hardware/scanner" element={<ScannerSettings/>}/>
            <Route path="hardware/printer" element={<PrinterSettings/>}/>
            <Route path="hardware/cameras" element={<VisionCameras/>}/>
            <Route path="hardware/camera-wall" element={<VisionCameraWall/>}/>
            <Route path="hardware/counter-recordings" element={<VisionCounterRecordings/>}/>
            <Route path="hardware/product-photos" element={<VisionProductPhotos/>}/>
            {sakshEnabled&&<Route path="hardware/counter-mic" element={<CounterMicTest/>}/>}
            <Route path="backup" element={<BackupRecovery/>}/>
            <Route path="audit" element={<Audit/>}/>
            <Route path="settings" element={<Settings/>}/>
            <Route path="product-cleanup" element={<ProductCleanup/>}/>
          </Route>
        </Route>

        {/* Legacy route compatibility: preserve old bookmarks while moving navigation. */}
        <Route path="reports/day-close" element={<Navigate to="/operations/daily-closing" replace/>}/>
        <Route path="shifts" element={<Navigate to="/pos/shifts" replace/>}/>
        <Route path="returns" element={<Navigate to="/pos/returns" replace/>}/>
        <Route path="sales" element={<Navigate to="/pos/sales" replace/>}/>
        <Route path="scanner-settings" element={<Navigate to="/admin/hardware/scanner" replace/>}/>
        <Route path="offline-queue" element={<Navigate to="/pos/offline" replace/>}/>
        <Route path="stock-count" element={<Navigate to="/inventory/count" replace/>}/>
        <Route path="purchases" element={<Navigate to="/purchasing/receive" replace/>}/>
        <Route path="suppliers" element={<Navigate to="/purchasing/suppliers" replace/>}/>
        <Route path="procurement" element={<Navigate to="/purchasing/procurement" replace/>}/>
        <Route path="price-history" element={<Navigate to="/reports/supplier-trends" replace/>}/>
        <Route path="reorder" element={<Navigate to="/reports/stock-health" replace/>}/>
        <Route path="transfers" element={<Navigate to="/inventory/transfers" replace/>}/>
        <Route path="automation" element={<Navigate to="/purchasing/ocr" replace/>}/>
        <Route path="users" element={<Navigate to="/admin/users" replace/>}/>
        <Route path="audit" element={<Navigate to="/admin/audit" replace/>}/>
        <Route path="printer-settings" element={<Navigate to="/admin/hardware/printer" replace/>}/>
        <Route path="settings" element={<Navigate to="/admin/settings" replace/>}/>

        <Route path="*" element={<HomeRedirect/>}/>
        </Route>
        </Route>
        </Route>
      </Route>
    </Route>
  </Routes></Suspense></>;
}
