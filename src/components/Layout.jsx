import { useEffect, useMemo, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { ChevronRight, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import OfflineStatus from "./OfflineStatus";
import SaaSBanner from "./SaaSBanner";
import ShopSelector from "./ShopSelector";
import UserMenu from "./UserMenu";
import AnimatedBrand from "./AnimatedBrand";
import SpiritualImageTile from "./SpiritualImageTile";
import { watchThemePreference } from "../lib/theme";
import { MAIN_MODULES, menuLabelForPath } from "../config/navigation";
import GlobalPhoneScannerHost from "./GlobalPhoneScannerHost";
import PurchaseAlertCenter from "./PurchaseAlertCenter";
import ShopAlertCenter from "./ShopAlertCenter";

const COLLAPSE_KEY = "wineshop_sidebar_collapsed_v1";

function pageMeta(pathname) {
  const parts = pathname.split("/").filter(Boolean);
  if (!parts.length) return { title: "WineShopPOS", crumbs: [] };
  const labels = {
    pos: "Sell", products: "Products", purchasing: "Stock In",
    inventory: "Stock", operations: "Day & Staff", owner: "Owner Center",
    reports: "Reports & Insights", admin: "Settings", account: "My Account",
    sales: "Sales", returns: "Returns & Voids", shifts: "Shift & Day Close", scanner: "Scanner",
    labels: "Barcode Labels", receive: "Receive Stock", procurement: "Procurement", intelligence: "Intelligence",
    count: "Stock Count", transfers: "Transfers", expenses: "Expenses", approvals: "Approvals",
    customers: "Customer & Credit", offline: "Offline Queue", profit: "Profit Intelligence",
    exceptions: "Loss & Exceptions", recommendations: "Recommendations", share: "WhatsApp Summary",
    compliance: "Liquor Compliance", users: "Users", access: "Access Control", hardware: "Hardware", backup: "Backup & Recovery",
    settings: "Settings", printer: "Printer", help: "Help & Manual",
    payroll: "Payroll", staff: "Staff Performance", "excise-register": "Excise Register", "invoice-profit": "Invoice Profit", ask: "AI Manager",
  };
  // Unknown parts still read as a title ("purchase-planner" -> "Purchase Planner"), never lowercase.
  const titleCase = (part) => part.split("-").filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
  const crumbs = parts.map((part) => labels[part] || titleCase(part));
  const exact = menuLabelForPath(`/${parts.join("/")}`);
  if (exact && parts.length > 1) crumbs[crumbs.length - 1] = exact;
  return { title: crumbs.at(-1), crumbs };
}

export default function Layout() {
  const { profile } = useAuth();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSE_KEY) === "1");
  const [mobileOpen, setMobileOpen] = useState(false);
  const meta = useMemo(() => pageMeta(location.pathname), [location.pathname]);

  useEffect(() => localStorage.setItem(COLLAPSE_KEY, collapsed ? "1" : "0"), [collapsed]);
  useEffect(() => watchThemePreference(() => profile?.theme || "SYSTEM"), [profile?.theme]);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    function onResize() {
      if (window.innerWidth > 780) setMobileOpen(false);
    }
    function onKeyDown(event) {
      if (event.key === "Escape") setMobileOpen(false);
    }
    window.addEventListener("resize", onResize);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const compactSidebar = collapsed && !mobileOpen;
  const shellClass = [
    "app-shell",
    collapsed ? "sidebar-collapsed" : "",
    mobileOpen ? "mobile-sidebar-open" : "",
  ].filter(Boolean).join(" ");

  return <div className={shellClass}><GlobalPhoneScannerHost/>
    <aside className="sidebar" aria-label="Application navigation">
      <AnimatedBrand collapsed={compactSidebar}/>
      <nav className="nav-menu" aria-label="Main navigation">
        {MAIN_MODULES.filter((item) => item.roles.includes(profile?.role)).map((item) => {
          const Icon = item.icon;
          return <NavLink
            key={item.path}
            to={item.path}
            className={({ isActive }) => isActive ? "nav-item active" : "nav-item"}
            title={compactSidebar ? item.label : undefined}
          >
            <Icon size={19}/>{!compactSidebar ? <span>{item.label}</span> : null}
          </NavLink>;
        })}
      </nav>
      <SpiritualImageTile shopId={profile?.shop_id} collapsed={compactSidebar}/>
      <button
        className="sidebar-collapse"
        onClick={() => setCollapsed((v) => !v)}
        title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
      >
        {collapsed ? <PanelLeftOpen size={18}/> : <><PanelLeftClose size={18}/><span>Collapse</span></>}
      </button>
      <button
        type="button"
        className="mobile-sidebar-close"
        aria-label="Close navigation"
        onClick={() => setMobileOpen(false)}
      >
        <X size={20}/>
      </button>
    </aside>

    {mobileOpen ? (
      <button
        type="button"
        className="mobile-sidebar-backdrop"
        aria-label="Close navigation"
        onClick={() => setMobileOpen(false)}
      />
    ) : null}

    <main className="main-area">
      <header className="topbar consolidated-topbar">
        <div className="topbar-page-context">
          <button
            className="mobile-sidebar-toggle"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Toggle navigation"
            aria-expanded={mobileOpen}
          >
            <PanelLeftOpen size={19}/>
          </button>
        </div>
        <div className="topbar-shop-hero"><ShopSelector/></div>
        <div className="topbar-actions"><ShopAlertCenter/><PurchaseAlertCenter/><OfflineStatus/><UserMenu/></div>
      </header>
      <SaaSBanner/>
      {/* Page name sits below the shop banner, never inside it. */}
      <div className="page-titlebar">
        <h1>{meta.title}</h1>
        {/* Breadcrumb only when it adds something (not "POS & Billing" under "POS & Billing"). */}
        {meta.crumbs.length > 1 || meta.crumbs[0] !== meta.title ? <div className="breadcrumbs">
          {meta.crumbs.map((crumb, index) => (
            <span key={`${crumb}-${index}`}>
              {index ? <ChevronRight size={13}/> : null}{crumb}
            </span>
          ))}
        </div> : null}
      </div>
      <div className="page-area"><Outlet/></div>
    </main>
  </div>;
}
