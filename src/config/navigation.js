import {
  BarChart3,
  Boxes,
  Building2,
  ClipboardList,
  Package,
  Settings,
  ShoppingCart,
  Store,
} from "lucide-react";

export const MAIN_MODULES = [
  { path: "/pos", label: "POS & Billing", icon: ShoppingCart, roles: ["ADMIN", "MANAGER", "CASHIER"] },
  { path: "/products", label: "Products", icon: Package, roles: ["ADMIN", "MANAGER"] },
  { path: "/purchasing", label: "Purchases & Suppliers", icon: Store, roles: ["ADMIN", "MANAGER"] },
  { path: "/inventory", label: "Inventory", icon: Boxes, roles: ["ADMIN", "MANAGER"] },
  { path: "/operations", label: "Operations", icon: ClipboardList, roles: ["ADMIN", "MANAGER", "CASHIER"] },
  { path: "/owner", label: "Owner Center", icon: Building2, roles: ["ADMIN"] },
  { path: "/reports", label: "Reports & Compliance", icon: BarChart3, roles: ["ADMIN", "MANAGER"] },
  { path: "/admin", label: "Settings & Admin", icon: Settings, roles: ["ADMIN"] },
];

export const MODULE_TABS = {
  pos: [
    { path: "/pos", label: "Billing", roles: ["ADMIN", "MANAGER", "CASHIER"], hint: "Make a new bill: scan bottles, take payment, print." },
    { path: "/pos/sales", label: "Bills", roles: ["ADMIN", "MANAGER", "CASHIER"], hint: "Past bills. Open one to reprint or check it." },
    { path: "/pos/returns", label: "Returns & Voids", roles: ["ADMIN", "MANAGER", "CASHIER"], hint: "Take back bottles from a customer or cancel a wrong bill." },
    { path: "/pos/shifts", label: "Cashier Shift", roles: ["ADMIN", "MANAGER", "CASHIER"], hint: "Open your shift with starting cash and close it at the end." },
  ],
  products: [
    { path: "/products", label: "Product Master", roles: ["ADMIN", "MANAGER"], group: "Everyday", hint: "Every product with its price, barcode and low-stock alert. Editing here never changes stock." },
    { path: "/products/bulk-import", label: "Add Many Products", roles: ["ADMIN", "MANAGER"], group: "Everyday", hint: "Create several new products at once by typing or from a photo. Adds products only, no bottles." },
    { path: "/products/labels", label: "Barcode Labels", roles: ["ADMIN", "MANAGER"], group: "Everyday", hint: "Print barcode stickers for bottles that have none." },
    { path: "/products/import", label: "Import from Old Software", roles: ["ADMIN", "MANAGER"], group: "First-time setup", hint: "One-time setup: bring products and opening stock from your old billing software (CSV or Excel)." },
  ],
  purchasing: [
    { path: "/purchasing/receive", label: "Receive Stock", roles: ["ADMIN", "MANAGER"], group: "Bring stock in", hint: "Enter a supplier invoice. This is how new bottles are added to stock." },
    { path: "/purchasing/ocr", label: "Scan Invoice Photo", roles: ["ADMIN", "MANAGER"], tier: "PLUS", group: "Bring stock in", hint: "Take a photo of a supplier invoice. The app reads it, you check it, then receive the stock." },
    { path: "/purchasing/invoices", label: "Saved Invoices", roles: ["ADMIN", "MANAGER"], tier: "PLUS", group: "Bring stock in", hint: "All invoices read from photos or email, including ones not yet received." },
    { path: "/purchasing/planner", label: "What to Order", roles: ["ADMIN", "MANAGER"], tier: "PRO", group: "Order from suppliers", hint: "Which products to reorder, how many and by when, based on your sales, festivals and dry days." },
    { path: "/purchasing/procurement", label: "Purchase Orders", roles: ["ADMIN", "MANAGER"], tier: "PLUS", group: "Order from suppliers", hint: "Make an order for a supplier, approve and send it, then receive it when goods arrive." },
    { path: "/purchasing/suppliers", label: "Suppliers", roles: ["ADMIN", "MANAGER"], group: "Order from suppliers", hint: "Supplier names, phone numbers and details." },
    { path: "/purchasing/intelligence", label: "Supplier & Cost Trends", roles: ["ADMIN", "MANAGER"], tier: "PRO", group: "Analysis", hint: "How supplier prices and landed cost have changed, and which suppliers do best." },
  ],
  inventory: [
    { path: "/inventory", label: "Current Stock", roles: ["ADMIN", "MANAGER"], group: "Everyday", hint: "Bottles in stock now. Record damage, breakage or missing bottles here." },
    { path: "/inventory/count", label: "Physical Count", roles: ["ADMIN", "MANAGER"], group: "Everyday", hint: "Count the bottles on the shelf and fix the app count to match." },
    { path: "/inventory/transfers", label: "Shop-to-Shop Transfer", roles: ["ADMIN", "MANAGER"], tier: "PLUS", group: "Everyday", hint: "Move bottles between your own shops." },
    { path: "/inventory/intelligence", label: "Stock Health", roles: ["ADMIN", "MANAGER"], tier: "PRO", group: "Analysis", hint: "Which products are overstocked, slow or not selling, and the money tied up in stock." },
    { path: "/inventory/ageing", label: "Old Stock & Ageing", roles: ["ADMIN", "MANAGER"], tier: "PRO", group: "Analysis", hint: "How long stock has been sitting, oldest first." },
  ],
  operations: [
    { path: "/operations/shifts", label: "Cashier Shift", roles: ["ADMIN", "MANAGER", "CASHIER"], group: "Daily", hint: "Open your shift with starting cash and close it at the end. Same page as in POS & Billing." },
    { path: "/operations/daily-closing", label: "Daily Closing", roles: ["ADMIN", "MANAGER"], group: "Daily", hint: "Automatic end-of-day status: whether each day's shifts and cash are closed. Read-only." },
    { path: "/operations/expenses", label: "Expenses", roles: ["ADMIN", "MANAGER"], group: "Daily", hint: "Record shop spending like rent, salary advance or tea." },
    { path: "/operations/approvals", label: "Waiting for Approval", roles: ["ADMIN", "MANAGER"], group: "Daily", hint: "Returns, shift closes, counts and transfers that need a manager OK." },
    { path: "/operations/customers", label: "Customer Credit", roles: ["ADMIN", "MANAGER"], tier: "PLUS", group: "Daily", hint: "Customers who buy on credit and how much they owe." },
    { path: "/operations/offline", label: "Offline Bills", roles: ["ADMIN", "MANAGER", "CASHIER"], group: "Devices", hint: "Bills made while the internet was down, waiting to upload." },
    { path: "/operations/phone-scanner", label: "Use Phone as Scanner", roles: ["ADMIN", "MANAGER", "CASHIER"], group: "Devices", hint: "Pair a phone so its camera scans barcodes for this computer." },
  ],
  owner: [
    { path: "/owner", label: "Overview", roles: ["ADMIN"], tier: "PRO", group: "How the shop is doing", hint: "Today and this month at a glance: sales, profit, stock and alerts." },
    { path: "/owner/profit", label: "Profit", roles: ["ADMIN"], tier: "PRO", group: "How the shop is doing", hint: "Profit after purchase cost, by day, product and category." },
    { path: "/owner/invoice-profit", label: "Profit per Bill", roles: ["ADMIN"], tier: "PRO", group: "How the shop is doing", hint: "Profit on every single bill after discounts and returns." },
    { path: "/owner/exceptions", label: "Losses & Red Flags", roles: ["ADMIN"], tier: "PRO", group: "How the shop is doing", hint: "Things that may mean lost money or stock, and what to check." },
    { path: "/owner/recommendations", label: "Suggested Actions", roles: ["ADMIN"], tier: "PLUS", group: "Advice", hint: "What to do next: reorders, dead stock, price and margin issues." },
    { path: "/owner/ask", label: "AI Manager", roles: ["ADMIN"], tier: "PRO", group: "Advice", hint: "Ask questions about your shop in plain words." },
    { path: "/owner/staff", label: "Staff", roles: ["ADMIN"], group: "Staff", hint: "How each staff member is performing." },
    { path: "/owner/payroll", label: "Payroll", roles: ["ADMIN"], group: "Staff", hint: "Staff salaries and payments." },
    { path: "/owner/share", label: "WhatsApp Summary", roles: ["ADMIN"], tier: "PLUS", group: "Send updates", hint: "A ready-made daily summary to send on WhatsApp." },
    { path: "/owner/telegram", label: "Telegram Alerts", roles: ["ADMIN"], group: "Send updates", hint: "Automatic alerts and messages to you, staff and suppliers on Telegram." },
  ],
  reports: [
    { path: "/reports", label: "Reports & Downloads", roles: ["ADMIN", "MANAGER"], hint: "Sales, purchase and stock reports you can download." },
    { path: "/reports/excise-register", label: "Excise Register", roles: ["ADMIN", "MANAGER"], hint: "Brand- and pack-wise stock register for the excise department." },
    { path: "/reports/compliance", label: "License Details", roles: ["ADMIN", "MANAGER"], hint: "Your shop licence and state details used by compliance reports." },
  ],
  admin: [
    { path: "/admin/settings", label: "Shop Settings", roles: ["ADMIN"], group: "Shop", hint: "Shop name, address, GST, bill format and other shop details." },
    { path: "/admin/users", label: "Users", roles: ["ADMIN"], group: "People & access", hint: "Add staff logins and set who is cashier or manager." },
    { path: "/admin/access", label: "Role Permissions", roles: ["ADMIN"], group: "People & access", hint: "What a cashier, manager and owner are each allowed to do." },
    { path: "/admin/audit", label: "Change History", roles: ["ADMIN"], group: "People & access", hint: "Who changed what and when." },
    { path: "/admin/hardware", label: "Printers, Scanners & Cameras", roles: ["ADMIN"], group: "Devices & data", hint: "Set up the bill printer, barcode scanner and shop cameras." },
    { path: "/admin/backup", label: "Backup & Recovery", roles: ["ADMIN"], group: "Devices & data", hint: "Download a backup of your shop data or restore it." },
    { path: "/admin/product-cleanup", label: "Delete Test Products", roles: ["ADMIN"], group: "Devices & data", hint: "Remove products created by mistake. Products with sales or purchases are protected." },
  ],
};

// Label for an exact menu path, so page titles and breadcrumbs match the menu.
export function menuLabelForPath(pathname) {
  for (const list of Object.values(MODULE_TABS)) {
    const hit = list.find((tab) => tab.path === pathname);
    if (hit) return hit.label;
  }
  return null;
}
