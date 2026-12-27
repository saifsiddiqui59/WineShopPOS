# WineShopPOS User Manual — Master Reconsolidation

<!-- WINEPOS_V2_CURRENT_BEGIN -->
## Current V2 User Guide Update

**Current product/documentation generation: V2**

> This section is the current user-facing reference where an older section
> conflicts with current production behavior.

### Current application areas

Depending on role and shop authorization, WineShopPOS currently covers or has
developed workflows around:

- POS billing
- barcode scanning
- payments
- receipt printing
- products/categories
- inventory
- suppliers
- purchases / PO / receiving / GRN
- returns/refunds
- sale void
- cashier shifts
- physical stock count
- stock adjustment
- stock transfer
- reports / Owner Center
- reorder / Purchase Coach intelligence
- Leakage Shield / exception review
- OCR invoice review
- offline foundation
- owner WhatsApp summary
- AI Manager (Owner Center)
- Telegram alerts
- Vision Checkout (CCTV, counter watch, photo bill)

### Cashier workflow

Keep the cashier flow simple:

```text
SCAN
→ CART
→ PAY
→ PRINT
```

### V2 user-visible capabilities

As V2 features are verified/implemented, this same manual will document:

- landed cost views
- receipt lot/batch traceability
- stock ageing
- FIFO/rotation views
- controlled discount/price overrides
- standardized reasons
- Accountant/Tally-ready export
- loyalty
- coupons/promotions
- gift vouchers/store credit
- supplier performance score
- expanded transfer lifecycle
- shared Approval Center additions
- Leakage Shield additions
- Purchase Coach additions

A feature should not be shown as available to users until the actual
application implementation is verified.

### AI Manager (PRO)

The old "Ask WineShopPOS" assistant is now **AI Manager** (Owner Center → AI Manager). It answers questions and prepares changes you confirm. See the **AI Manager (PRO)** chapter. If AI is unavailable, billing and every other page keep working.

### Role rule

UI visibility is not security. Backend/RLS/RPC authorization remains
authoritative for ADMIN, MANAGER and CASHIER permissions.

### Manual versioning

This remains the single master WineShopPOS User Manual.
Future V2/V3 changes update this same file; Git and V2 chapter records preserve
history.
<!-- WINEPOS_V2_CURRENT_END -->

<!-- WSP_DEC2026_BEGIN -->
## What's new — December 2026

### Automatic nightly backup (December 2026)

- The shop is copied every night, at about 1:30 AM, to private storage in India. Each copy is test-restored and compared with the shop before it counts as good.
- **Settings → Backup & Recovery** shows the last good backup. If a night is missed, linked Telegram owners get a "Backup missed" message at about 10 AM.
- **Change History** and the daily accounting entries now show the last 2 months. Older entries are kept in the backup storage. Bills, purchases, stock, payments and reports keep all their dates.

### Safer billing and simpler discounts (December 2026)

- **Discounts** no longer need manager approval. Pick a reason and complete the sale. Changing an item's price still needs approval for a Cashier.
- **Offline sales** are shown as saved only after this device has really stored them. If saving fails, the bill stays open with the message "Sale was NOT saved on this device".
- **Retry Same Checkout** keeps the bill on hold if the internet drops again, so one payment cannot become two bills.
- **Close Shift** checks this device's offline bills again and stays blocked if they are waiting or cannot be read.

### New menu — where everything is (December 2026)

The menu is now grouped by the job you are doing. Every page shows a one-line "what this page is for" under the tabs, and old links still open the new page. Who can open each page has not changed.

| Section | Pages (old name in brackets) |
|---|---|
| **Sell** (was POS & Billing) | Billing · Bills (Sales) · Returns & Voids · Cashier Shift (Shift) · Customer Credit (Operations → Customer & Credit) · Offline Bills (Operations → Offline Queue) · Use Phone as Scanner (Operations → Phone Scanner) |
| **Products** | Product Master · Add Many Products (Manual / OCR Add) · Barcode Labels · *First-time setup:* Import from Old Software (Shop Import) |
| **Stock In** (was Purchases & Suppliers) | Receive Stock · Scan Invoice Photo (Invoice OCR) · Saved Invoices (Invoice Inbox) · What to Order (Purchase Planner) · Purchase Orders (Procurement) · Suppliers |
| **Stock** (was Inventory) | Current Stock (Stock & Products) · Physical Count (Stock Count) · Shop-to-Shop Transfer (Transfers) |
| **Reports & Insights** (was Reports & Compliance) | Reports & Downloads · Excise Register · License Details (Liquor Compliance) · Stock Health (Inventory → Intelligence) · Old Stock & Ageing (Inventory → Ageing & FIFO) · Supplier & Cost Trends (Purchase Intelligence) |
| **Day & Staff** (was Operations) | Daily Closing · Expenses · Waiting for Approval (Approvals) · Staff (Owner Center → Staff) · Payroll (Owner Center → Payroll) |
| **Owner Center** | Overview · Profit (Profit Intelligence) · Profit per Bill (Invoice Profit) · Losses & Red Flags (Loss & Exceptions) · Suggested Actions (Recommendations) · AI Manager · WhatsApp Summary · Telegram Alerts |
| **Settings** (was Settings & Admin) | Shop Settings · Users · Role Permissions (Access Control) · Change History (Audit Log) · Printers, Scanners & Cameras (Hardware) · Backup & Recovery · Delete Test Products (Product Cleanup) |

**Stock rule:** bottles enter stock only through **Stock In → Receive Stock**. Products pages never change stock.


This section describes features added in December 2026. Where an older section of this manual disagrees, this section is current.

### Purchase Planner (Stock In → What to Order, PRO)

- Shows **what to order, how much and by when** for every product: stock today against the next 14 days of expected sales.
- Groups products into **Order now**, **Order within 7 days**, **Order within 14 days** and **Later**, using supplier delivery time and purchase orders already placed.
- Learns from your sales: weekdays, payday week, returns, and days the shelf was empty (left out of the forecast).
- **India calendar** (Maharashtra): festivals, dry days, Navratri, Ganpati visarjan, IPL. Add a dry day with **Add dry day** (in **Dry days & festivals**); your edits are kept.
- **Order everything short** builds a draft order; share the summary on WhatsApp or Telegram.
- Smart Recommendations, Inventory Intelligence and AI Manager all read the same planner numbers.
- A daily owner email and a 9 AM Telegram purchase summary are sent automatically when set up.

### Telegram Alerts (Owner Center → Telegram Alerts)

- Free and automatic. Tap **Connect Telegram** once on your phone.
- Add people (staff, partners) and groups with an invite link, and invite suppliers so purchase orders reach them on Telegram.
- Automatic: shift close summaries, the 9 AM purchase summary and important shop alerts. Choose per recipient.
- **Send a message** to chosen recipients from the app.
- **Approves AI changes**: the chats that receive AI Manager approval codes (see AI Manager).

### Owner Center

- **Overview** compares the selected period with the previous one and shows high-priority alerts.
- **Profit** (was Profit Intelligence): net revenue − FIFO cost = gross profit; minus expenses = operating profit; category and brand profit.
- **Profit per Bill** (was Invoice Profit): profit on every bill after discounts and approved returns.
- **Staff** (now under Day & Staff): sales, returns, voids and cash differences per cashier.
- **Payroll** (now under Day & Staff): staff salaries, absences and advances; paid salary and advances are recorded as Salary expenses; payslips.
- **Losses & Red Flags** (was Loss & Exceptions): things that may mean lost money or stock, with what to check next.
- **AI Manager**: questions and owner-confirmed changes (see AI Manager).

### Products and stock

- Edit Product shows the current stock with **Receive purchase** and **Correct stock** buttons.
- A new product starts with 0 stock. New bottles come in only through **Stock In → Receive Stock** (with cost). After **Create Product**, the app opens Receive Stock with a line for that product already added. **Stock → Current Stock → Stock Adjustment** is only for corrections (damage, broken, missing, returns, count correction).
- **"Low-stock alert at"** (formerly *Minimum Stock*) on the product form is the warning level, not the number of bottles in stock. Editing a product never changes stock.

### Sell (POS & Billing)

- The shop banner is shown whole at the top of every page; the page name sits on its own line under it.
- Billing has a compact toolbar (ONLINE / STOCK / SCANNER READY, **Tips**, **Auto Print**, **Clear Bill**). **This Device Camera** sits next to the search box; the USB scanner always works without a button.
- The bill panel fits the screen: the item list scrolls while **Quick Add**, **Amount to collect**, **CASH / UPI / CARD** and **Complete Sale** stay visible.
- **Quick Add** buttons ₹5 / ₹10 / ₹15 / ₹20 bill a real stocked product (a snack or cigarette at exactly that price). If none is set up the button says **Not set up**; if two match it refuses to guess.
- The **floating bill** (counter floater) stays on top of other windows. After the first item it shows +₹5 / +₹10 / +₹15 / +₹20, CASH / UPI / CARD and **Complete sale · ₹total**, so the cashier can finish a sale without switching windows.
- **Photo bill** (optional, per PC): the cashier takes a photo, WineShopPOS suggests the product, the cashier confirms. Prices always come from WineShopPOS.

### Reports & Insights

- **Excise Register**: Maharashtra FL/BR-II brand- and pack-wise stock register in bottles and bulk litres, from your stock records.

### Vision Checkout (Settings → Printers, Scanners & Cameras, optional)

- **Live CCTV**: see your existing cameras inside WineShopPOS (needs the camera relay on the billing PC). **Camera wall** shows all channels.
- **Counter watch**: alert when items are on the counter with no bill, and when a camera goes offline. **Counter clips** saves short clips to a folder on the PC.
- **Product photos**: teach products from phone photos for Photo bill. Products the cashier confirms are learned automatically.
- **Shared library**: photo fingerprints taught in one shop help every shop selling the same product (matched by barcode, or brand + name + size). Only fingerprints are shared, never your photos or sales. Two switches on the Product photos page turn using and sharing on or off.
- **Label reader (optional cloud AI)**: when switched on by the provider, hard photos are read from the label text. Prices always come from WineShopPOS.
<!-- WSP_DEC2026_END -->

## 1. What changed

WineShopPOS now groups work into eight clear areas instead of showing every feature in the main sidebar.

- Sell — the counter: bills, returns, cashier shift, customer credit
- Products — the catalogue (never changes stock)
- Stock In — receive supplier invoices, what to order, suppliers
- Stock — what is on the shelf, physical count, transfers
- Reports & Insights — reports, excise register and analysis
- Day & Staff — daily closing, expenses, approvals, staff, payroll
- Owner Center — owner-only overview, profit, losses and advice
- Settings — shop details, users, devices, backups

You only see modules allowed for your role.

## 2. Roles

### Cashier
Use POS, sales lookup, returns where permitted, current shift, scanner and offline queue. Management/owner/admin screens are hidden.

### Manager
Use cashier functions plus products, procurement, inventory, stock count, transfers, expenses, approvals, customer credit and operational reports.

### Admin / Owner
Use all authorized shop functions including users, Owner Center, profit, exceptions, hardware, compliance configuration, backup evidence and audit.

You cannot change your own role from the account menu.

## 3. Top Bar and Account Menu

Top-right shows:
- current shop,
- online/offline status,
- your avatar/name.

Click your avatar for:
- My Profile,
- Account Settings,
- Security,
- Help & Manual,
- Logout.

You may update display name, phone and profile image URL. Email/role/shop security are controlled by administration.

## 4. Sell (formerly POS & Billing)

### Normal sale

1. Open Sell → Billing.
2. Scan a barcode.
3. Confirm the product appears in the cart.
4. Scan the same barcode again to increase quantity.
5. Adjust quantity if needed.
6. Optionally select a known customer while online.
7. Enter a discount if applicable and pick its reason. No approval is needed.
8. Select CASH, UPI or CARD (the bill panel keeps these and **Complete Sale** visible while the item list scrolls).
9. For UPI/Card, record the reference if available.
10. Select Complete Sale.
11. Print the receipt if needed (or switch on **Auto Print**).

### Quick Add (₹5 / ₹10 / ₹15 / ₹20)

The Quick Add buttons add one real stocked product at that exact selling price whose name contains "snack" or "cigarette". To set one up, create the product in Products with that price and receive its stock in Stock In → Receive Stock. A button says **Not set up** when no product matches, and refuses when two products match.

### Floating bill

Select the floating bill button to open a small window that stays on top of other apps. It shows the current bill, and after the first item: +₹5 / +₹10 / +₹15 / +₹20, CASH / UPI / CARD and **Complete sale · ₹total**. It uses the same sale as the main screen. If a discount or price change needs a reason, it sends you back to the app. After a sale it shows **Sale saved**; if a sale fails it says **Open the app to see why**.

### Unknown barcode

If the barcode is unknown:
- PRODUCT NOT FOUND is shown.
- Manager/Admin can select Add Product with this Barcode.
- The scanned barcode is prefilled.

### Scanner behavior

WineShopPOS POS supports three clearly different scan methods:

1. **Physical barcode scanner** — a USB/Bluetooth keyboard-style barcode scanner
   works automatically on the POS page. Rapid scanner input ending with Enter is
   separated from normal human typing.
2. **Camera Scan on This Device** — uses the camera attached to the phone, tablet
   or PC currently running WineShopPOS.
3. **Phone as Barcode Scanner** — pairs a separate phone to the PC POS so the
   phone behaves like a wireless barcode gun.

If the physical scanner appears unreliable, open Scanner diagnostics from the POS
module or Admin Hardware.

### Quick Products

Quick Products is collapsible. Open it only when you want to tap common products.
Typing in product search still shows Search Results directly.


### V5_16 Use Phone as Scanner

Scanner options on the Billing page:

- **Barcode Scanner** — physical USB/Bluetooth barcode machine; always on, no button needed.
- **This Device Camera** — the camera button next to the product search box.
- **Use Phone** — separate phone sends barcodes to this PC (Sell → Use Phone as Scanner).

To use a separate phone:

1. PC: open **Use Phone** and select **Connect Phone**.
2. PC displays a QR.
3. Separate phone: scan the QR and open the WineShopPOS link.
4. Wait until the phone says **Connected to PC**.
5. Tap **Start Camera**.
6. Scan the product.
7. The phone waits for PC acknowledgement and shows whether the PC added the
   product or rejected the barcode.
8. The camera starts again only after the PC acknowledges the previous scan.

If the phone says that the PC did not confirm receipt, do not scan another item.
Use **Retry Sending Last Barcode**. Retrying the same scan does not intentionally
add a second item because the same event ID is reused.

The QR is valid for 10 minutes. **New QR** or **Disconnect** ends use of the old
PC listener.

Dark mode should show the scanner instructions/statuses with high contrast.

### Phone as Barcode Scanner

On the PC:

1. Open Sell → Billing.
2. Open **Sell → Use Phone as Scanner**.
3. Select **Connect Phone Scanner**.
4. A temporary QR code appears for 10 minutes.

On the separate phone:

1. Scan the QR with the phone camera app.
2. Open the WineShopPOS scanner link.
3. Select **Start Scanning**.
4. Point the phone camera at a product barcode.
5. The barcode is sent to the paired PC and the PC performs the normal product
   lookup/cart action.
6. The phone scanner automatically starts again after a successful scan.

The phone only sends barcode numbers. The sale, price, stock check, payment and
receipt remain on the authenticated PC.

Use **Disconnect** on the PC when finished. Do not share the temporary QR code.

## 5. Sales / Returns / Voids

Open Sell → Bills to find invoices.

For a return:
1. open Returns & Voids,
2. choose original invoice/product,
3. enter return quantity and reason,
4. submit request,
5. Manager/Admin approves where required,
6. approved returned quantity is added back to inventory through the controlled backend.

Never manually increase stock to imitate a return.

## 6. Shift & Day Close

1. Open Sell → Cashier Shift.
2. Enter opening cash and open shift.
3. Work normally through the day.
4. At closing, enter actual cash and request close.
5. Review expected cash and difference.
6. Manager approves close where required.

When Telegram Alerts are connected, the owner gets a shift summary on Telegram when a close is requested and when it is closed. Day & Staff → Daily Closing shows the whole day.

Closing is blocked while this device still has unsynced/conflicting offline sales, or if its offline bills could not be read. In that case reload the page and try again.

## 7. Products

### Add/Edit

Managers/Admins use Products → Product Master.

Maintain:
- barcode,
- SKU,
- name/brand/category,
- bottle size,
- case size,
- purchase price,
- MRP/selling price,
- **Low-stock alert at** (formerly minimum stock: the warning level, not the stock count),
- active/inactive status.

Editing product details never changes stock. Edit Product shows the current stock with **Receive purchase** and **Correct stock** buttons. A new product starts at 0; after **Create Product**, Stock In → Receive Stock opens with a line for it.

### Product Image while adding a product

When Add Product already has a product name (for example from Invoice OCR),
WineShopPOS automatically starts a Product Image preview. You do not need to click
Find Product Image just to see the first suggestion.

You can still:
- review/find a different product-image match,
- upload JPEG/PNG/WebP,
- use Open Camera.

When you save a new product without choosing/uploading an image, WineShopPOS runs
the same automatic Product Image workflow used from the Products page. The image
operation finishes before Add Product returns to Invoice OCR / Products.

Product Image processing does not change the physical barcode.

### Barcode Labels

1. Open Products → Barcode Labels.
2. Search/select product.
3. Choose number of copies.
4. Select Print Labels.
5. Choose installed barcode/label printer in system print dialog.
6. Verify paper size/calibration before bulk printing.

## 8. Stock In (formerly Purchases & Suppliers)

### Receive Stock

Use Receive Stock for direct supplier invoice receiving. Enter supplier/invoice/items and confirm. Stock increases only after controlled purchase receipt succeeds. **This is the only way bought bottles enter stock** (so cost and FIFO are right).

### What to Order (Purchase Planner) PRO

Shows what to order, how much and by when, grouped Order now / within 7 days / within 14 days / Later. It uses sales, supplier delivery days, open purchase orders and the Maharashtra calendar (festivals, dry days, payday week, IPL). **Order everything short** makes a draft purchase order; **Send on Telegram** sends it straight to a supplier who joined on Telegram, otherwise a ready-made WhatsApp message opens. See What's new — December 2026.

### Purchase Orders (formerly Procurement) PLUS

Purchase order flow:

1. Create Draft PO.
2. Submit for Approval.
3. Manager/Admin approves.
4. Mark PO Sent when sent to supplier.
5. On arrival, select PO and enter supplier invoice/date.
6. Receive Goods.
7. Inventory and stock movements update transactionally.

Also use Procurement for supplier payments and purchase returns.

### Supplier & Cost Trends (formerly Purchase Intelligence) PRO

Now under Reports & Insights. Use it to view:
- invoice OCR,
- product purchase-price history,
- supplier price comparison,
- supplier outstanding/return/payment statistics,
- estimated margin impact.

OCR is a draft assistant. Always review extracted quantities, product match and price before receiving.

## 9. Stock (formerly Inventory)

### Current Stock

Shows live stock for every product. **Stock Adjustment** on this page is for corrections only: Stock Correction, Damage, Broken, Missing, Customer Return, Supplier Return. Bought stock goes through Stock In → Receive Stock.

### Physical Count (formerly Stock Count)

1. Start a count.
2. Walk through the store and scan products.
3. Record physical quantities.
4. Submit count.
5. Manager approves.
6. Approved differences create stock adjustments/movements.

### Shop-to-Shop Transfer (formerly Transfers) PLUS

1. Source requests transfer to another shop in same organization.
2. Destination approves.
3. Source dispatches — source stock decreases.
4. Mark In Transit.
5. Destination receives — destination stock increases.
6. Destination completes transfer.

Do not use manual adjustments instead of the transfer workflow.

### Stock Health (formerly Inventory Intelligence) PRO

Now under Reports & Insights. Use this screen to identify:
- stockout risk,
- out of stock,
- dead stock,
- overstock,
- fast/slow stock.

Explain My Stock summarizes movement categories for a selected product. Reorder-risk products can create a draft PO after selecting supplier.

## 10. Day & Staff (formerly Operations)

### Daily Closing

Automatic end-of-day checks with a day summary. Open it only when a completed day needs attention.

### Expenses

Managers/Admins record operating expenses such as rent, salary, electricity, transport and maintenance. If an entry is wrong, Void it with a reason instead of deleting history.

### Waiting for Approval (formerly Approvals)

This page consolidates pending operational approvals such as returns, shift closes, stock counts, transfers and purchase orders.

### Staff

Sales, returns, voids and cash differences per cashier for the chosen period (moved here from Owner Center).

### Payroll

Staff, monthly salary, absences and advances. Paying salary or an advance records a Salary expense. Print a payslip per person.

### Customer Credit (now under Sell) PLUS

Use Sell → Customer Credit to:
- add customer,
- record Udhaar/charge,
- record payment received,
- review outstanding balance.

Normal POS customer capture remains optional.

### Offline Bills (now Sell → Offline Bills)

If internet fails after the catalog was loaded:
- continue emergency billing,
- the sale is encrypted/queued locally (if you see **Sale was NOT saved on this device**, the bill is still open: try again before taking the next customer),
- reconnect,
- synchronize,
- resolve any conflict instead of forcing inventory.

Never clear browser data while unsynced offline sales exist.

## 11. Owner Center

### Overview PRO

Shows revenue, bills, gross profit, operating profit, expenses, low stock, inventory cost and cash variance for the current shop, each compared with the previous period, plus high-priority alerts.

### Profit (formerly Profit Intelligence) PRO

Shows revenue, COGS, gross profit, SKU margins, and profit by category and brand. Older sales created before cost snapshots may not have complete historical COGS.

### Profit per Bill (formerly Invoice Profit) PRO

Profit on every bill after discounts and approved returns.

### Losses & Red Flags (formerly Loss & Exceptions) PRO

Flags operational events for review using neutral wording. It does not accuse staff of fraud.

### Suggested Actions (formerly Recommendations) PLUS

Shows rule-based suggestions such as stockout risk, dead/overstock and shift variance, with links to the relevant action screen.

### WhatsApp Summary PLUS

1. Open WhatsApp Summary.
2. Review generated text.
3. Select Share with Owner.
4. WhatsApp/WhatsApp Web opens.
5. Select recipient and manually send.

WineShopPOS does not automatically send or schedule WhatsApp messages. For automatic messages use Telegram Alerts.

### Telegram Alerts

Connect the owner's Telegram once, then add people, groups and suppliers with invite links. Shift summaries, the 9 AM purchase summary and important alerts arrive automatically; **Send a message** sends to chosen recipients; **Approves AI changes** chooses who receives AI Manager approval codes.

### AI Manager PRO

Ask about the shop or tell it what to change; see the AI Manager (PRO) chapter.

## 12. Reports & Insights (formerly Reports & Compliance)

### Reports / Exports

Choose date range and export:
- sales CSV,
- purchases CSV,
- current inventory CSV,
- expenses CSV.

Confirm any accountant/Tally import format with your accountant before relying on it.

### Excise Register

Maharashtra FL/BR-II brand- and pack-wise stock register (opening, received, sold, closing) in bottles and bulk litres, built from your stock records. Pick the period, view the summary or day by day, and download CSV (with a licensee signature line for printing).

### Stock Health, Old Stock & Ageing, Supplier & Cost Trends

Analysis pages moved here from Stock and Stock In (see chapters 8 and 9).

### License Details (formerly Liquor Compliance)

Admin stores verified license/state metadata. The application does not currently claim generic state excise compliance. Only enter verified values supplied for the licensed shop.

## 13. Settings (formerly Settings & Admin)

### Users

Shop Admin can create Manager/Cashier accounts. Shop Admin cannot create another Admin. Activate/deactivate operational users from Users.

### Role Permissions (formerly Access Control)

The complete access matrix for each role.

### Printers, Scanners & Cameras (formerly Hardware)

Scanner diagnostics and receipt printer settings. Barcode labels are under Products. Optional Vision Checkout pages:

- **Cameras** — add your CCTV cameras (needs the camera relay installed once on the billing PC) and switch on Counter watch (no-bill alert, camera offline alert), Counter clips and Photo bill per PC.
- **Camera wall** — all cameras on one screen, with full screen.
- **Counter recordings** — clips saved to a folder on the billing PC, with the bills around each clip.
- **Product photos** — teach products from photos, run an accuracy test, and choose whether to use and share the shared library.

### Delete Test Products (formerly Product Cleanup)

Admin-only cleanup for test products created by mistake. A safety check shows purchases and other references first; transaction history is protected.

### Backup & Recovery

The shop is backed up automatically every night. This page shows the last good backup, the last full monthly copy and a warning if the latest one failed. Nightly copies are kept for 30 days and monthly copies for 8 years. If the shop's data were ever lost, up to about one day of bills could be missing.

**Export Operational Snapshot** downloads a JSON file for reference only. It cannot rebuild the shop.

Restoring a backup is done by support, not from this page. Record restore-test evidence only after a test actually happened.

### Change History (formerly Audit Log)

Shows the last 2 months. Older entries are kept in the backup storage; ask support to look one up.

Admin can inspect technical audit history for changes/actions captured by the backend.

An UPDATE entry shows only the fields that changed, with the value before (**old**) and after (**new**). CREATE and DELETE entries show the whole record; a field that is not listed was empty. Entries saved before this change still show the full record twice.

## 14. Troubleshooting

### Product does not scan
- Open Scanner diagnostics.
- Test barcode `8900000010016`.
- Confirm scanner sends Enter after barcode.
- Confirm product is active and barcode matches Product Master.

### Sale says inventory changed
Refresh cloud stock and retry. Do not manually force a lower inventory number.

### Offline sale not syncing
Reconnect internet, open Offline Queue and retry synchronization. If conflict remains, Manager should review live stock.

### Previous checkout is unresolved
Do not take payment again and do not re-enter the bill. When the internet is back, select **Retry Same Checkout**. If the internet drops during the retry, the bill stays on hold; retry again later.

### OCR product match looks wrong
Do not confirm. Correct the product match/quantity/price first.

### Printer layout wrong
Use the correct installed printer, paper width (58/80mm) or label paper and recalibrate system printer settings.

### Subscription blocked
Contact the WineShopPOS software provider. Shop data access may be intentionally suspended by the platform owner.

## 15. Daily Shop Checklist

### Opening
- login,
- confirm Online status,
- open Cashier shift,
- scanner quick test,
- confirm printer paper.

### During day
- use POS for sales,
- use Receive Stock/PO workflow for stock-in,
- use Returns for customer returns,
- use Stock Adjustment (corrections only) and Physical Count rather than direct inventory editing,
- monitor Offline indicator.

### Closing
- sync offline queue,
- close shift and reconcile cash,
- review pending approvals,
- review low-stock recommendations,
- owner/manager reviews exceptions if needed.

## 18. Modern Theme and Dashboard

WineShopPOS now uses a modern light/dark visual system with Power BI-inspired business charts on management screens.

### Change theme

Use either:

- the theme button in the top-right application bar, or
- My Account → Account Settings → Theme.

Options:

- Light
- Dark
- System/Auto

System/Auto follows the device/browser light or dark preference. The theme should change immediately; saved account preference is reused on later sessions.

### Charts

Charts are management aids and do not replace transaction records. You will see visual trends in Owner Center, Profit, Reports, Stock Health and Supplier & Cost Trends. Hover/labels and the detailed tables should be used when exact values are needed.

## 19. Shop Settings — ADMIN

Open Settings → Shop Settings.

The Shop Admin can edit:

1. shop name,
2. address and phone,
3. registration number,
4. currency code/symbol,
5. invoice and purchase prefixes,
6. receipt paper size,
7. receipt footer,
8. configured tax enable/percentage.

Select **Save Shop Settings**. Successful changes are stored centrally and audited.

The shop slug is read-only. Subscription status and the access kill switch are platform-controlled and are not editable here.

## 20. Users and Role Access — ADMIN

Open Settings → Users to create staff and manage their role/status.

### Cashier

Cashier is the fast-selling role. It can use POS/scanner, permitted sales/returns, its shift and offline queue. Cashier cannot edit product master, purchases, inventory, Owner Center or administration.

### Manager

Manager can run operational workflows: products, purchases, suppliers, inventory, stock count/transfers, expenses, approvals, customer credit and reports. Manager cannot open Owner Center or Shop Admin administration.

### Shop Admin

Shop Admin has all authorized shop functionality, including Owner Center, users, role management, Shop Settings, backup and audit.

### Change staff role

For a non-admin staff row, choose **Cashier** or **Manager** in the Role field. Role changes are applied through the secure user-management function. ADMIN is platform-controlled and cannot be assigned from this screen.

Open Settings → Role Permissions for the complete access matrix.

## 21. Help / About & User Manual

Open the user menu from your name in the top-right corner, then select
**Help / About**.

Select **Open Full User Manual** to open the complete WineShopPOS manual in a
new browser tab. The manual includes its own clickable table of contents.

WineShopPOS does not use a separate Help category in the main application
navigation.
<!-- SUPPLIER_MASTER_OCR_PATCH -->

### Install WineShopPOS on Windows

Windows users can download the official desktop-shortcut package from the Account **About** area:

1. Open the top-right user menu.
2. Open the Account **About** area.
3. Select **Install WineShopPOS on Windows**.
4. Extract `WineShopPOS_Customer_Windows_Setup.zip`.
5. Double-click `WineShopPOS_Windows_App_Setup.cmd`. The app opens.
6. Sign in as the shop's Admin.
7. DEV only for now: the approval page for the shop's own free AI account opens by itself. Sign in there with the shop's own email and approve Luna, once for each shop. See **DEV Luna: this shop's own free AI account**.
8. From then on use the new Desktop or Start Menu shortcut.

Microsoft Edge must already be installed. Administrator access is not required.
The package creates shortcuts only and always opens:

`https://wineshoppos.z29.web.core.windows.net/`

The package on the DEV site is separate: its shortcut is called **WineShopPOS DEV** and opens the DEV site, so it does not replace the live shortcut.

Run `WineShopPOS_Windows_App_Remove.cmd` to remove the shortcuts.

## Supplier Master and OCR Supplier Review

ADMIN and MANAGER can open **Stock In → Suppliers** to create, edit, deactivate or reactivate suppliers. While creating a Purchase Order, use **+ New Supplier** to create a supplier without leaving the PO, or **Edit Selected Supplier** to correct the selected supplier.

For invoice OCR, first analyze the invoice, then confirm an existing supplier or choose **Create Supplier From Invoice**. Review the OCR-proposed supplier name, GST/tax number and address before saving. The supplier must be confirmed before the OCR draft can proceed to Receive Stock. Stock changes only after the normal receive confirmation.

<!-- WSP_AI_VERIFIED_V1_START -->
## AI Manager (PRO)

AI Manager is the owner's assistant in **Owner Center → AI Manager**. Ask about the shop in plain words, or tell it what to change. Only **ADMIN** users can open it.

### What you can ask

- How is my business this week? (dashboard, Owner Center money numbers, staff and product profit in one answer)
- What were today's sales? Why did profit fall yesterday?
- What should I reorder today? Make a purchase order for Friday.
- Which products may run out this week? Which supplier increased prices?
- Are there shift differences or exceptions I should review?
- How do I receive stock / add a user / use Invoice OCR? (answers come from this manual's help knowledge)

### What AI Manager can change (you confirm every change)

| Say | What happens after you confirm |
|---|---|
| "3 Kingfisher broken", "2 Old Monk missing", "Set Old Monk stock to 40" (count correction) | Stock correction with a stock movement and reason. Bought stock is never added here: use Stock In → Receive Stock |
| "Change Old Monk price to 430", "Low-stock alert 10 for Kingfisher" | Product details updated (selling price cannot go above MRP) |
| "Hide Kingfisher Strong" / "Show it again" | Product hidden from billing (history is kept) or shown again |
| "Electricity bill 2400 paid by UPI" | Expense recorded in the chosen category |
| "Make a PO for Sai Distributors from the planner" or with items | Purchase order saved as **DRAFT**. Nothing is sent to the supplier |
| "Send today's summary to my Telegram", or any message | Message sent to your own Telegram |
| "Message Sai: send 2 cases Old Monk" | WhatsApp opens with the text; you press Send |

How it works:

1. AI Manager shows a card with the change (before → after, items and totals).
2. Tap **Confirm** to apply it or **Cancel** to drop it. Unconfirmed cards expire after 30 minutes.
3. For stock, prices, products, expenses and purchase orders, a **6-digit approval code** is sent to your Telegram. Type it on the card and tap **Apply change**. The code is valid 5 minutes; 5 wrong codes cancel the change; **Send new code** sends another.
4. The app must be open in the same shop as the change.

AI Manager cannot do refunds, voids, payments, users and roles, shift closing or deleting data. It tells you where to do these in the app.

### Approval codes on Telegram

- Your own Telegram (connected with **Connect Telegram** in **Owner Center → Telegram Alerts**) gets approval codes automatically.
- Tick **Approves AI changes** on another person's chat only if they may approve changes. Existing approvers get a message when an approver is added.
- Suppliers can never approve changes.
- If no approver chat is connected, changes apply on Confirm without a code, and the card suggests connecting Telegram.

### Cost

Simple "how do I" questions and repeated questions (same question within 10 minutes) are answered without the AI model. Other questions use a lower-cost model; only change requests use the stronger model.

### If AI is temporarily unavailable

Billing, stock, purchasing and every other workflow keep working. Try again after a short while.
<!-- WSP_AI_VERIFIED_V1_END -->

---

## V2 Phase 1 — OCR Product Resolution & Landed Cost

For purchase invoice OCR:

1. Analyze the invoice.
2. Confirm an existing supplier or create the reviewed supplier.
3. Every OCR line must resolve to a Product Master product.
4. Strong product matches are auto-selected but the line is still shown for
   confirmation.
5. Uncertain matches require human selection/confirmation.
6. Unmatched lines provide **Select Existing Product** and **Create New Product**.
7. Confirmed description-to-product mappings are saved as aliases for future invoices.
8. Review **Cases**, **Bottles / Case**, **Loose Bottles** and **Final Bottles**.
9. Only confirmed lines can be sent to Receive Stock.
10. Receive Stock shows landed-cost adjustments before inventory is posted.

Receipt-based ageing and FIFO views are available under Inventory after the
Phase-1 database migration is active.

---

## V2 POS and Billing Interface

The POS is arranged as a retail workstation:

1. Product search / barcode scanner
2. Optional customer/reward controls
3. Current Bill
4. Applicable override/reward controls
5. CASH / UPI / CARD selection
6. Complete Sale

On large screens the bill stays visible while products are scanned. On smaller
screens the interface stacks automatically to prevent overlapping buttons and
clipped fields.

The invoice screen provides a 58mm/80mm thermal receipt preview. Printing hides
normal application navigation and uses receipt-focused print styling.

<!-- V2_CURRENT_USER_WORKFLOWS_START -->
## V2 Current User Workflows

This section is authoritative where older manual wording conflicts.

### Receive multiple inventory products

Open **Purchasing → Receive Stock**.

1. Select supplier and invoice details.
2. Add all required product lines.
3. Confirm cases, bottles per case, loose bottles and final bottle quantity.
4. Enter purchase price and optional batch/expiry.
5. Add applicable landed-cost charges/discounts.
6. Review and confirm Receive Stock.

### Receive an invoice with OCR

Open **Purchasing → Purchase Intelligence** and use Invoice OCR.

For every OCR line:

1. Review description and quantity interpretation.
2. Accept a strong match only when correct.
3. For uncertain lines, select the correct existing product.
4. For unmatched lines, use Select Existing Product or Create New Product.
5. Confirm the mapping; WineShopPOS stores it as a product alias.
6. Confirm cases, bottles per case, loose bottles and final bottles.
7. Continue through controlled Receive Stock.

Unresolved OCR lines must not post inventory.

### Discount or price override

At POS:

1. Add products.
2. Enter discount/change item sale price only when required.
3. Select a standardized reason.
4. For a discount only, complete the sale. No approval is needed; the reason is saved on the bill.
5. If a Cashier changed an item's price, select Request Approval. MANAGER/ADMIN reviews it in **Day & Staff → Waiting for Approval**.
6. Complete the price-changed sale after approval.

Changing controlled pricing after approval requires a new approval.

### Customer loyalty

At POS select the customer, review points, enter points to redeem, preview
benefits, and complete checkout. The database revalidates balances.

Authorized managers/admins can manage loyalty adjustments from
**Sell → Customer Credit**.

### Coupons and promotions

Managers/admins create promotions from **Sell → Customer Credit**. Promotions
can use fixed/percentage discounts, coupon codes, minimum purchase, maximum
discount, validity dates and automatic application. POS eligibility is
revalidated at checkout.

### Gift voucher and store credit

From **Sell → Customer Credit**, authorized managers/admins can grant store
credit and issue gift vouchers.

At POS select the customer for store credit or enter a gift-voucher code,
preview the tender, then complete sale. These are non-cash tender, not hidden
manual discounts.

### Accountant / Tally-ready export

Open **Reports & Exports**, select the date range, then choose
**Export Accountant / Tally-ready Ledger**. The output contains ledger-oriented
date, voucher, debit, credit, reference and narration rows. The accountant
should validate final ledger-name mapping for the target Tally company.

### Supplier Performance Score

Open **Purchasing → Purchase Intelligence**. The score uses available evidence
such as fill rate, on-time receipts, returns, price stability and purchase
activity. It is decision support, not an accusation or contractual rating.

### Purchase Coach

Open **Purchasing → Purchase Intelligence → Purchase Coach**. It can flag
REORDER, NO_MOVEMENT, OVERSTOCK and MARGIN_RISK using stock, demand and recent
purchase/supplier evidence.

### Advanced stock transfer

Open **Stock → Shop-to-Shop Transfer**.

`REQUESTED → APPROVED → DISPATCHED → IN_TRANSIT → RECEIVED → COMPLETED`

Use the action for the current state; do not directly edit stock to imitate a
transfer.

### Leakage Shield

Open **Owner Center → Losses & Red Flags** as ADMIN. Review neutral
signals such as cash variance, unusual refunds/discounts, repeated approved POS
overrides, large store-credit grants and high-value vouchers.

### Add a new user

Open **Settings → Users** as ADMIN. Create/invite the user through the current user
management workflow, then assign the intended shop membership and role.

### View historical data

Use the relevant screen:

- Sales: **POS → Sales**
- Stock/movements: **Inventory**
- Audit activity: **Settings → Change History**
- Purchase/supplier history: **Purchasing → Purchase Intelligence**

History availability depends on retained production records and screen filters.
Deleted or never-retained records cannot be assumed recoverable.
<!-- V2_CURRENT_USER_WORKFLOWS_END -->


<!-- PRODUCT_MASTER_REAL_CATALOGUE_20260831 -->
## Product Master — real product onboarding

### Add one product

Open **Products → Product Master → Add Product**.

1. Scan or enter Barcode. Barcode is mandatory in this normal form.
2. Enter Product Name, Brand, Category, Size, pricing and pack information.
3. SKU is generated automatically; you do not type it.
4. There is no Opening Stock field.
5. Save the Product.

The Product starts with stock 0. Use **Stock In → Receive Stock**
when physical stock is actually received.

### Add many products manually

Open **Products → Bulk Product Import**.

- Add as many rows as required.
- Barcode can be left blank in this bulk workflow.
- Review Product Name, Size, Category and commercial fields.
- Create the batch; WineShopPOS generates every SKU automatically.
- Bulk Product creation does not increase inventory.

### Add new products from Invoice OCR

1. Open **Stock In → Scan Invoice Photo**.
2. Analyze the supplier invoice and confirm the supplier.
3. Existing products are matched normally.
4. When several lines are unmatched, click **Bulk Create Unmatched Products**.
5. Review the new Product Master rows in Bulk Product Import.
6. Create the products. Barcode can be added later.
7. WineShopPOS returns the created Product IDs to their OCR invoice lines.
8. Review cases, units/case, final bottles and purchase price per bottle.
9. Confirm every line.
10. Send the confirmed draft to Receive Stock.

### Find products that still need barcodes

Open Product Master and use **All**, **With Barcode** or **Without Barcode**.
Choose **Without Barcode**, open **Edit**, scan/enter the physical barcode and save.

## Invoice Inbox and stored supplier invoices
<!-- V3_API_AUTOMATION_20260831 -->
ADMIN/MANAGER users can use **Stock In → Saved Invoices** in the V3 preview. Filter by Year, Month and Status. **View Original** opens the private invoice through temporary secure access. **Review OCR** reopens stored OCR. `POSSIBLE_DUPLICATE` must be resolved before Receive Stock. An Inbox invoice does not mean stock was received; only **Confirm & Receive Stock** changes inventory. Manual App OCR storage is part of V3. Email remains pending until the real Gmail/Google Workspace connection is authorized and tested.

### Email invoices in V3 (20260831T123139Z)
V3 Email invoice automation is deployed on branch `V3`. Gmail uses a dedicated App Password kept only in Azure Function settings. Unread PDF/JPEG/PNG invoices from a registered EMAIL channel are polled every 5 minutes, deduplicated, stored in private Blob, OCR-processed, and routed to Invoice Inbox. Inventory remains unchanged until a human completes Receive Stock. WhatsApp V3-01B is preserved but ON HOLD.

### Demo / Test Data Reset
ADMIN users can open **Settings → Demo / Test Data Reset** during testing. Type **DELETE DEMO DATA** exactly and accept the confirmation. This clears operational test data such as products, purchases, sales, inventory, suppliers and invoice-review records together. Shop identity, users, settings, categories and Email sender mapping remain available.

This is destructive and is intended for controlled test/demo cleanup.

### Email attachment larger than 4 MB
When a registered shop Email sends a supported invoice PDF/JPG/PNG larger than 4 MB, WineShopPOS does not OCR or receive stock from that oversized attachment. The system replies from the central WineShopPOS Gmail account with the filename, size, current 4 MB limit and a request to compress and resend.

### Barcode demo behavior
USB/Bluetooth HID scanners may terminate a barcode with **Enter or Tab**. WineShopPOS normalizes scanner whitespace/control characters while preserving leading zeros. Use **POS → Scanner Test** to confirm the device before a live billing demo.

### Invoice financial reconciliation
When Invoice OCR recognizes invoice-level values such as Freight/Carting, Cash Discount, Other Deduction, TCS, Stamp Duty or other additions, WineShopPOS pre-fills **Landed Cost Adjustments**. Always review the values before receiving stock. If a printed invoice total is available, WineShopPOS compares it with the calculated landed total and shows **MATCH** or **REVIEW**.

### Supplier Invoice / Reference
The Supplier Invoice / Reference field is optional for the operator. WineShopPOS uses the OCR invoice number when available. If the invoice number cannot be read or is absent, WineShopPOS supplies an internal `AUTO-...` reference so stock receiving is not blocked.

### Invoice Email acknowledgement
For an authorized shop Email with a supported invoice attachment, WineShopPOS sends one automatic acknowledgement confirming that the Email was received and asking the sender to allow up to **1 hour** for it to appear in Invoice Inbox. Oversized attachments continue to use the separate >4 MB rejection message.

### Required fields
A red `*` identifies required fields. Fields explicitly labelled **optional** are not required.

### OCR Bulk Product suggestions
For unmatched OCR products, Bulk Product Import suggests **Brand** from the first word of the product name, **MRP** from a recognized invoice MRP column, and **Category** when the description or beverage brand matches an active category. Review all suggestions before creating products.

### Invoice total mismatch popup
If the calculated invoice does not match the printed invoice total, WineShopPOS shows a large warning with Calculated Invoice, Printed Invoice and Difference and blocks Receive Stock until reviewed.

### Scan barcode in Bulk Product Import
Click the Barcode field for the desired row and scan the bottle/can. The complete barcode should remain in that row. You can still type the barcode manually.

### Automatic Email polling paused
When the Email scheduler is paused, invoice Emails remain in the mailbox until the administrator enables automatic polling again.

### Better liquor invoice OCR
Invoice OCR now checks the supplier's printed item table rather than trusting only generic invoice fields. It recognizes common liquor-invoice columns even when suppliers use different headings, including combined headings such as MRP Brand. If Azure misses the Cases header/value but Rate/Case and Amount are reliable, WineShopPOS derives Cases only when the ratio is near an integer and validates the invoice-level case total when printed.

### Batch / Lot
When a Batch/Lot column exists, WineShopPOS preserves the raw OCR value during review and carries the reviewed value into Receive Stock and FIFO history. It does not invent corrected batch numbers when OCR is uncertain.

### Price/Bottle precision
Price/Bottle can contain more than two decimal places because it may be calculated from the printed line amount divided by final bottles. Precise unit cost is retained; invoice totals remain two-decimal currency amounts.

### FIFO: what to sell
Reports & Insights → Old Stock & Ageing marks the oldest tracked lot for each product as **SELL FIRST** and shows a **BOX-xxxxxx** code. Write that code on the physical carton/box. A full warehouse rack system is not required.

## Product Cleanup (Admin)
Settings → Delete Test Products can permanently purge only a non-transactional test product after typing DELETE. Products with sales, purchases, returns, transfers, stock-count or transactional stock movement history are blocked and should be deactivated/corrected instead. POS Current Bill survives navigation to Scanner Test; use × Remove or Clear Cart explicitly.

## Invoice Inbox — friendly workflow labels

Open **Purchasing → Invoice Inbox** to see retained supplier invoice reviews.

| Display label | Meaning | Typical action |
| --- | --- | --- |
| **Needs Review** | OCR/human verification is incomplete. | Start Review / Resume Review |
| **Ready for Stock** | Review is complete and a saved Receive Stock draft is ready. | Continue Receive Stock |
| **Completed** | Inventory was received and a purchase receipt is linked. | View Receipt / View Original |
| **Possible Duplicate** | Duplicate decision is required. | Not Duplicate / Confirm Duplicate |
| **Duplicate — Closed** | Confirmed duplicate; do not receive again. | View evidence |
| **Cancelled** | Review was closed only; original invoice remains saved and inventory was not changed. | Reopen Review |
| **OCR Failed / Processing Failed** | Processing needs investigation. | Investigate / Cancel Review |

**Cancel Review is not delete.** It retains the original document and does not change inventory.

**Completed** is the user-facing term for internal status `RECEIVED`.

### Save & Close versus Apply on Product Edit

- **Save & Close** saves and returns to Product Master.
- **Apply** saves and keeps the Edit Product screen open.

Selling Price remains a manual product-master value. POS blocks zero Selling Price instead of silently substituting MRP.

## Login status troubleshooting — V3-07

WineShopPOS distinguishes a genuine disabled/suspended account from a temporary authorization verification failure.

- **Account Disabled** is shown only for a verified inactive profile.
- **Shop Access Suspended** is shown only for verified disallowed shop access.
- A transient backend JWT timing error is retried automatically before the user sees an error.
- A valid active account should enter the application without a browser refresh.

<!-- RELEASE_WITH_AI_EVAL_SKIPPED_20260901 -->
## Edit Product — Selling Price
On **Edit Product**, enter the Selling Price and choose **Save & Close**. The screen verifies the saved Selling Price before closing. If the saved value cannot be verified or differs, the form stays open and shows an error so the value can be corrected or retried.

The Edit Product screen uses **Save & Close** and **Cancel**. The former **Apply** action and duplicate top-right **Back** / **Close** controls are removed.

<!-- OCR_BULK_PRODUCT_SYNC_FIX_20260902 -->
## First invoice when Product Master is empty
Use: **Invoice OCR → Confirm Supplier → Bulk Create Unmatched Products → return to OCR → review/confirm each line → reconcile → Send Confirmed Draft to Receive Stock → Receive Stock**.

Before products exist, `No existing product match found` is normal. After Bulk Create succeeds, the rows should show **Created product linked** and the products should appear in Products. Do not run Bulk Create again for products that were already created.

For reconciliation, compare **Invoice Rate/Case** with **Reviewed Rate/Case** and use the **Gap (Inv - Rev)** column to identify the exact line causing a mismatch. Changing Reviewed Rate/Case automatically recalculates Price/Bottle from Bottles/Case.

Creating Product Master records does not increase stock. Stock changes only through Receive Stock.

<!-- POS_SALES_RECEIPT_REPORT_SORT_20260902 -->
## POS receipt, Sales and Reports
After successful payment, WineShopPOS opens the completed receipt and requests the browser print dialog. Use **Print Receipt** if automatic printing is dismissed. Sales reloads from Supabase and includes **Refresh Sales**. Reports refreshes current transactions before charts/totals. On read-only lists, click headers: `↕` sortable, `↑` ascending, `↓` descending. Click again to reverse direction.

<!-- SALES_SPLIT_LOADER_20260902 -->
## If stock reduced but Sales looks empty
Do not repeat the bill immediately. Open Sell → Bills and click Refresh Sales. Existing completed invoices should load from Supabase. If a read fails, WineShopPOS shows a visible data-refresh notice. Use View to open and print an existing receipt.

<!-- AUTOPRINT_SRNO_SHIFT_CASH_20260902 -->
## Automatic receipt printing
Use **Auto Print: ON/OFF** in POS Billing or Printer Settings. OFF opens the receipt without automatically opening the print dialog. ON opens both the receipt and print dialog. This preference belongs to the current browser/device.

## Sr. No. and list sorting
Read-only sortable lists show **Sr. No.**. Ageing and FIFO Rotation Queue also support sorting. FIFO starts in its operational FIFO order until you click a header.

## Shift Actual Cash
Expected Cash is calculated by WineShopPOS. Actual Cash is the physical cash counted in the drawer. Enter it explicitly before Request Close. If a CLOSE_REQUESTED amount is wrong, use **Update Actual** before **Approve Close**. WineShopPOS recalculates variance and records the correction in the audit trail.

<!-- PREMIUM_UI_PRODUCT_IMAGES_FIFO_PRIORITY_20260902_V2 -->
## Product bottle/can images
Add Product and Edit Product support an optional JPEG, PNG or WebP bottle/can image up to 5 MB. Use an image you own or are permitted to use. Images appear in Products, Inventory and POS.

## Ageing and FIFO priority
Normal read-only lists may use Sr. No. Ageing and FIFO instead show stable Product Ref plus Age Priority/FIFO Priority. FIFO Priority 1 means SELL FIRST. Sorting another column changes only the view and does not renumber the operational priority.

## UI polish
WineShop POS uses a short cheers/reveal brand animation, subtle Royal 21 gold treatment, lightweight menu/page feedback, and a user menu that stays above page content. Theme remains under My Account → Account Settings.

<!-- BRAND_THEME_REFINEMENT_20260902_V3 -->
## Brand animation and themes
WineShop POS shows a short two-glass cheers animation when the app layout loads. The mark can replay when you hover, focus or click the logo. It does not continuously loop.

Royal 21 uses a subtle gold highlight approximately every six seconds.

Choose **System**, **Light** or **Dark** under **My Account → Account Settings**. System follows the device preference. Both Light and Dark use the same WineShop POS wine-and-gold brand language. Reduced-motion device settings disable decorative motion.

<!-- REFERENCE_BRANDING_TRUE_BLACK_20260902_V4 -->
## Premium branding and Dark theme
Royal 21 appears as a large centered gold shop identity with crown and subtle periodic shine. Dark theme uses black/charcoal rather than dark blue. Light theme remains available from **My Account → Account Settings**.

<!-- BRAND_SPIRIT_TILE_V6_CANONICAL -->
## Spiritual image tile
Below Settings, click + or drag/drop a JPEG/PNG/WebP image. Drag the bottom handle up/down to change tile height. The tile collapses with the sidebar.

## Sidebar collapse
Collapse now narrows the whole sidebar and gives the freed space to the main application.

<!-- EXACT_REFERENCE_PIXEL_ANIMATION_V7 -->
## Premium brand animation
WineShop POS now plays the same five visual stages shown in the approved reference artwork. Hover, focus or click the logo to replay it. Royal 21 uses the same approved gold/crown stages and repeats its short sequence approximately every six seconds.

<!-- ROYAL21_CROWN_COST_V8 -->
## Royal 21 header
Royal 21 remains stationary in the center header while its crown rotates continuously. The header is contained above the application content and does not cover POS or purchasing screens.

<!-- ROYAL21_Y_AXIS_DARK_TILE_V9 -->
## Royal 21 header
Royal 21 is displayed prominently in the center header. The crown revolves in a 3D side-to-side/Y-axis motion while the shop name remains stationary. In Dark mode the spiritual image tile uses a true black background.

<!-- ROYAL21_3D_SHIMMER_PITCH_BLACK_V10 -->
## Royal 21 header appearance
Royal 21 appears on a pitch-black premium tile with a subtle shimmer. The crown has a stronger 3D revolving effect, and the spiritual image tile also appears pitch black in Dark mode.

<!-- USER_CROWN_FULL_HERO_PITCH_BLACK_V11 -->
## Royal 21 premium header
Royal 21 uses the jeweled crown supplied for the shop, rotating in a side-to-side 3D/Y-axis motion. The complete center header area carries a subtle gold shimmer. Dark mode uses pitch-black application and module backgrounds.

<!-- DEMO_SAFE_ROYAL_HERO_V12 -->
## Royal 21 premium header
Royal 21 is presented in the full center header with a restrained gold-light effect and light shimmer. Its jeweled crown rotates around its own vertical axis. The Shop Admin control remains fixed above the hero effects on the right.

<!-- FORT_ONLY_TOP_HERO_V14B -->
## Demo center header
The center header displays a Rajasthan-inspired fort visual while existing shop context behavior remains available behind the presentation layer.

<!-- EXACT_USER_REFERENCE_BANNER_V15 -->
## Royal 21 header artwork
The center header displays the supplied Royal 21 Rajasthan artwork directly.

<!-- PRODUCT_MASTER_OCR_PREVIEW_V1 -->
## Product Master preview improvements
Product Master shows Purchase, MRP and Selling separately. OCR-created products carry detected bottle size and MRP when available. Selling defaults to MRP + ₹15 for new OCR products but remains editable. Background refresh no longer clears values while editing a product.

<!-- PREVIEW_CURATED_7_PRODUCT_IMAGES_V4 -->
## Product images in V3 preview
The seven current demo products show recognizable product imagery in Product Master when no image has been uploaded yet. Uploading an image through Edit Product continues to override the preview fallback automatically.

<!-- V5A_RESPONSIVE_RESIZABLE_PREVIEW_20260902 -->
## Responsive screens and adjustable Product Master columns
WineShopPOS V3 preview adapts the navigation, header, cards, forms and page spacing to desktop, laptop, tablet and phone widths. On phone-sized screens, use the menu button to open the navigation drawer.

In Product Master, drag the small divider at the right edge of a column heading to make that column wider or narrower. Your widths are remembered in the current browser. Use **Reset column widths** above the table to return to the standard layout. Wide data tables may still scroll horizontally on smaller screens so values are not squeezed into unreadable columns.

<!-- V5A1_ONE_SIDED_COLUMNS_RESPONSIVE_REFINEMENT_20260902 -->
## Adjusting Product Master columns
Drag the **right edge** of a column. Its left edge stays in the same place; only its right edge moves. Columns to the left stay fixed. Widths are remembered in the browser and **Reset column widths** restores defaults. Smaller screens keep wide tables horizontally scrollable instead of squeezing values.

<!-- V5B_PURCHASE_CORRECTION_OCR_PACK_SAFETY_20260902 -->
## Correcting a completed purchase
Open **Stock In → Saved Invoices → View Receipt**. In **Completed Purchase Correction**, choose **Correct** on the affected line. Enter the correct Cases, Bottles/Case and Loose Bottles plus a reason. WineShopPOS keeps the supplier line amount unchanged and shows the resulting final bottles, inventory difference and corrected per-bottle price before confirmation.

The normal correction is allowed only while that receipt lot is completely unconsumed. If bottles from that FIFO lot were already sold/used, WineShopPOS blocks the correction and requires an advanced reversal workflow.

Before Receive Stock, WineShopPOS warns about package conflicts. CAN products normally suggest 24/case and glass/bottle products below 500 ml normally suggest 24/case, but these are review suggestions; supplier evidence and verified Product Master data take priority.

<!-- V5C_PURCHASE_VERIFICATION_FIFO_TABLE_USABILITY_20260903 -->
## Purchase verification and FIFO display
If OCR cannot prove Bottles/Case, Quantity Check shows REVIEW · OCR pack unconfirmed. Financial Variance shows the exact OCR-vs-landed difference. Purchase/correction tables show Size (ml). Purchase, Ageing and FIFO tables allow right-edge resizing with remembered widths. True Receipt Ageing uses Box Mark; hover it for the technical lot.

<!-- V5D_ACTIONABLE_VERIFICATION_FRIENDLY_FIFO_20260903 -->
## Actionable Purchase Verification
Purchase Verification cards are clickable. Amber means review; green means the business issue is resolved; neutral is informational. OCR Pack Evidence can remain amber because it represents original extraction. If Pack Resolution is green, no further OCR action is required.

Click Financial Check or Financial Variance to open Financial Reconciliation and see exactly how WineShopPOS reached the landed total, plus the remaining OCR invoice difference and a View Original Invoice action.

Ageing/FIFO uses a readable Receipt Ref such as METRI-02/09. Hover it to see the technical database lot for audit/debug.

<!-- V5E_HYBRID_VERIFICATION_ENGINE_20260903 -->
## 2026-09-03 — V5-E
V5-E Purchase Verification: amber means action required, green means resolved, historical OCR is neutral. Financial exceptions can be accepted as reviewed variance or marked OCR total incorrect with an audited reason; this does not change purchase amount, stock or FIFO. Receipt Ref remains user-facing; technical lot is internal.

<!-- V5F_PRODUCT_MASTER_FIRST_EXTERNAL_ENRICHMENT_20260903 -->
## OCR product matching and Find Product Info
WineShopPOS checks Product Master first. A spelling error such as TABORG can still suggest the existing Tuborg product; when you confirm it, WineShopPOS remembers that OCR wording for later invoices.

For a genuinely unresolved line, click Find Product Info. Review suggested barcode, corrected name, brand, size and reference image, then choose Use Candidate to prefill Add Product. If the suggested barcode already exists in Product Master, WineShopPOS links the existing product instead of creating a duplicate.

External catalogue information is a suggestion. Product Master becomes authoritative only after your approval.

<!-- V5G_OWNER_CENTER_QUALITY_20260903 -->
## Owner Center — active loss vs audited corrections
Loss & Exceptions separates **Requires Action** from **Resolved / Audited Activity**. A legitimate completed-purchase correction appears in green audited history and no longer counts as an active loss exception. Damage, missing stock, unexplained/manual corrections and other unresolved rules can still require review.

Profit Intelligence SKU columns can be resized from the column's right edge and retain their widths. Recommendations has a lookback/refresh control. WhatsApp Summary can be refreshed or copied; WineShopPOS still never sends WhatsApp messages automatically.

The top header uses the compact shop-name selector again.

<!-- V5G1_INVENTORY_RESIZE_20260903 -->
## Inventory Current Stock column widths
On Stock → Current Stock, drag a column's right edge to resize it. The left edge stays fixed and the selected column width is remembered in the browser.

<!-- V5H_FAST_POS_AND_HEADER_FIX_20260903 -->
## Fast POS Billing
Fast POS is optimized for counter speed:
1. Scan a barcode or type in the large search field.
2. You can also tap a category and product tile.
3. Current Sale remains visible with quantity controls and line totals.
4. Open Customer & Offers only for loyalty, coupons, store credit or gift vouchers.
5. Review Amount to Collect and choose CASH, UPI or CARD.
6. Complete Sale. A discount needs a reason but no approval; a Cashier's changed sale price still needs approval.

Inventory Current Stock columns use the right-edge resize control and remember widths in the browser.

## OCR product matching and catalogue lookup

A single exact existing supplier match is confirmed automatically. Ambiguous supplier matches remain manual.

WineShopPOS checks Product Master and learned aliases first. Weak similarity candidates are not auto-selected. If no reliable product exists, use **Search Product Catalogue** beside Product Resolution.

Catalogue results are suggestions only. If no result exists, use **Create OCR-Prefilled Product** or **Create New Product**. OCR prefills name, inferred brand/category, size, purchase price and bottles/case. Scan or type the barcode before saving if the catalogue did not provide one.

After returning to the invoice, review quantity and price and click **Confirm Line**. WineShopPOS learns that supplier description for future invoices. OCR and catalogue lookup never receive stock automatically.

## Error Messages During Invoice Review

WineShopPOS separates normal review guidance from system failures.

- Normal review guidance (for example, select a product or correct bottle quantity) can appear inside the page.
- A database, API or unexpected application failure appears in a larger **Something went wrong** dialog so the message is readable.
- Use **Close**, the **X** button, or the **Esc** key to dismiss the dialog.
- If **Confirm Line** fails, the line is not treated as confirmed. Review the displayed error before trying again.
- Alias learning during **Confirm Line** does not receive inventory by itself. Inventory is posted only through the authorized Receive Stock workflow.

## V5-F.2 Confirm Line preview retest

V3 preview: `https://wspv35c9453b6e9a1.z29.web.core.windows.net/v3-preview/`

For this regression:
1. Open Invoice OCR in the V3 preview.
2. Re-run the V5-F.2 test invoice.
3. Review the Product Master match and quantity/rate.
4. Click **Confirm Line**.
5. Expected: the prior `normalized_alias` generated-column error does not occur.
6. If a real system/database/runtime error occurs, WineShopPOS shows the larger error dialog with **Close**, **X**, and **Esc**.
7. Stop after Confirm Line verification for this focused test; do **not** use Receive Stock.

## Cancelled Invoice OCR review

Cancel Review keeps the original invoice saved and does not change stock.

To continue, use **Invoice Inbox → Reopen Review**, or select the same cancelled PDF again. If you select the same PDF again, WineShopPOS reopens and reuses the original invoice record before running OCR again.

## Products and Inventory

Products defines the item (name, barcode, category, pack and prices). Inventory holds the live quantity and audited stock movements. Inventory now shows key Product Master fields beside live stock.

## Physical Stock Count

Before a count starts, Stock Count shows current system stock. Start Stock Count only when ready to physically scan/count.

## Invoice dates

Supplier invoice dates use **DD/MM/YYYY**.

## Start a shift before billing

WineShopPOS will not allow a bill until you have an open shift. If no shift is open, POS shows **Start your shift before making any bill**.

1. Enter Opening Cash.
2. Select **Start Shift**.
3. Billing becomes available.

This rule applies to cashiers, managers and administrators.

## Barcode scanner settings

Barcode scanners still work automatically as keyboard input in POS. Scanner setup/testing is no longer a POS tab; administrators manage scanner hardware under **Settings → Printers, Scanners & Cameras**.

## Physical Stock Count

Stock Count is a physical count. Start a session, physically scan/count stock, compare it with the system quantity, submit the count, and have a manager/admin approve discrepancies.

## Products vs Inventory

Products defines the SKU/barcode/category/pack/prices. Inventory owns current stock, movements, counts and FIFO. They remain separate for data safety, while Inventory shows key Product Master information beside live stock.

## Mobile and smaller screens

WineShopPOS navigation, panels, tabs, forms and tables adapt to smaller screens. Wide tables remain horizontally scrollable rather than cutting off columns.

## Physical Stock Count scan/search
1. Start/select an OPEN Stock Count.
2. Scan each bottle; one scanner event adds one unit.
3. If needed, search by barcode, SKU, name, brand, category, subcategory or size.
4. NOT COUNTED means not physically checked.
5. MARKED ZERO means explicitly confirmed zero.
6. Use Mark Unseen = 0 only after the physical walk/count is complete.
7. Submit, then Manager/Admin approves discrepancies.

## POS scanner rule
POS remains barcode scan-first. **Scan barcode or search product** is the cashier's primary product-entry workflow. Manual search is fallback.

## V5 Product image and mobile capture
Edit Product → **Try Another Image** opens the India/Global gallery. **Open Camera** captures a product photo from a phone. **Scan Barcode** opens the phone camera barcode scanner. Camera/barcode scanning uses a free/open-source browser library; no paid scanning service is introduced.

## V5 Purchase Receiving Workspace
Use Invoice OCR, then open **Purchase Receiving Workspace**. Review product match/create, Cases, Bottles/Case, Loose, Final Bottles, Rate/Case, Price/Bottle, MRP and financial reconciliation. Use **Confirm as Posted** or **Correct Pack** line-by-line. Barcode may be Known, Scan Now or Assign Later and does not block receiving. Inline-created products begin with zero stock. **Approve & Receive Stock** is online-only. Offline draft edits are encrypted locally and show OFFLINE/SYNCING/SYNCED state. Products → **Barcode Setup (N)** shows products still missing barcode.

`ml`, `cl` and `l` are liquid measurement units. Unknown size is review-required; WineShopPOS does not silently invent 750 ml.

### V5.17 Mobile Camera Barcode Recognition

If **This Device Camera** or **Use Phone** opens the camera but does not read the
barcode:

1. keep the complete barcode inside the white rectangle;
2. hold the phone roughly 10–20 cm from the bottle/can;
3. move slightly farther away if the image looks blurry;
4. avoid strong glare on glossy labels;
5. use **Torch On** in low light when available;
6. use **Zoom +** once if the barcode remains too small;
7. use **Switch Camera** if the wrong camera was selected;
8. select **Retry Scanner** after changing distance/light.

WineShopPOS first tries the device's native barcode detector when available and
then automatically switches to the high-resolution compatibility scanner.
Manual barcode entry remains available as a fallback.

### V5.19 Mobile Barcode Recognition

The camera scanner is optimized for common 1D product barcodes such as EAN/UPC.

For best results:
1. keep the complete bars and printed numbers inside the rectangle;
2. hold the phone about 10–20 cm away;
3. keep the bottle/can still for 2–3 seconds;
4. if blurry, move slightly farther away before using Zoom +;
5. use Torch in poor light or on glossy labels;
6. use Switch Camera if the wrong lens is active;
7. typed barcode remains available for damaged/curved labels.

The scanner performs multiple local center-region decode passes. No paid barcode
recognition service is used.

### Global Phone Barcode Scanner

PC:
1. Open Sell → Use Phone as Scanner.
2. Select Connect Phone.
3. Scan the QR once.
4. Keep using the paired phone while the WineShopPOS authenticated app is open.
5. Use Replace / Reconnect Phone to rotate the pairing.
6. Use Disconnect Phone to invalidate the current PC listener.

Phone:
- Auto Scan ON reopens the scanner after an acknowledged scan.
- Auto Scan OFF lets you press Scan Barcode for each item.
- Forget This PC removes the saved phone pairing.

The current V5.19 pairing persists until explicit disconnect/replacement/forget;
it no longer uses the historical 10-minute timeout. Treat the QR as a possession
credential and do not share it.

The phone scanner sends barcode events only. Product, stock, shift, receiving and
sale authority remains on the authenticated WineShopPOS PC/browser.

### Add Product Product Image

The Add Product page keeps one `Find Product / Image` action.
Product Image preview still loads automatically before save when a candidate is
available. Secure image selection/import and the post-save automatic Product
Image workflow remain unchanged. Image processing never changes barcode.

### V5.20C Product Image and Scanner

**Add Product**
1. Enter Product Name. Brand and Size improve the result.
2. WineShopPOS automatically searches Product Images before a barcode is required.
3. The first safe preview may appear automatically.
4. Use **Try Another Image** / **Find Product Images** to inspect the India or Global choices.
5. Select the image you want.
6. Scan/type the physical product barcode separately.
7. Save Product. WineShopPOS attaches the exact selected image after Product Master creation and verifies that the barcode and product identity did not change.

**OCR invoice review**
- When an OCR line is already linked to Product Master, use **Edit Product** if its Product Master details/image need correction.
- Save or Cancel returns to the same OCR review.

**Phone Scanner**
- On the PC: Sell → Use Phone as Scanner → Connect Phone.
- On the phone: scan the QR once.
- Camera opens once after connection and reopens after every acknowledged scan.
- Use **Scan Barcode** whenever you manually close and want to reopen the camera.
- Pairing stays saved until Disconnect Phone / Forget This PC.

**Camera scanner**
- The scanner opens full screen.
- Align the complete 1D barcode inside the guide.
- Pinch with two fingers to zoom when the camera supports optical zoom.
- Switch Camera and Torch remain available.

<!-- V5_23A_PURCHASE_PREPARE_PRODUCT_USER_GUIDE_20260909 -->
## Purchase Receiving — Prepare New Product safely

When a supplier invoice contains a product that is not in Product Master:

1. In Purchase Receiving choose **Prepare Product**.
2. Verify Product Name, Size, Bottles/Case, MRP and optional barcode.
3. Choose **Use on This Purchase**.
4. The row now shows a pending product. **Nothing has been created in Product Master yet.**
5. Complete pack, identity and financial checks.
6. Choose **Approve & Receive Stock**.

Only a successful receive creates the prepared Product Master and posts stock. If
Receive Stock fails, is cancelled, or is never submitted, the prepared product and
pending barcode are not committed to Product Master.

If an existing Product Master has no barcode, a scanned barcode is also kept pending
until the same successful receive.

This safety rule applies to products originating from Purchase/OCR. The normal
Product Master **Add Product** screen remains available for deliberate master-data
administration outside a purchase.
<!-- /V5_23A_PURCHASE_PREPARE_PRODUCT_USER_GUIDE_20260909 -->

<!-- OCR_RETURN_VOID_IMAGES_20260919 -->
## OCR spelling correction and barcode-first Returns / Voids

### OCR product spelling normalization

WineShopPOS applies these deterministic OCR corrections before invoice product
resolution:

- `KFULTRA` becomes `KF ULTRA`.
- `STORNG` becomes `STRONG`.

These are exact-token corrections only. Normal invoice review and confirmation
rules remain in place.

### Returns and Voids — scan the product first

Open **Sell → Returns & Voids**.

1. Scan the bottle/can barcode in **Scan product barcode or enter invoice number**.
2. WineShopPOS lists accessible invoices containing that product.
3. Review Invoice, Business Date, Sold, Returned, Pending and Available quantities.
4. Select the correct invoice.
5. WineShopPOS loads all invoice lines and shows the remaining returnable quantity.
6. Enter return quantity and reason, then submit the return request.
7. Manager/Admin approval remains required before returned stock is restored.
8. Manager/Admin may use **Void Entire Sale** only when WineShopPOS marks the
   selected invoice as a clean completed sale with no pending/approved return activity.

A barcode scan is only an invoice lookup. It never returns stock, refunds money
or voids a sale automatically.

Cashiers are limited to their allowed own-sale scope. Manager/Admin can search
the current shop.

### Product images

Product image completion was performed once in the background for the current
PROD catalogue. There is no permanent bulk-image button in Product Master.

Use normal **Edit Product** image controls only when a specific product image
needs correction or replacement.
<!-- /OCR_RETURN_VOID_IMAGES_20260919 -->

<!-- RETURN_VOID_LOOKUP_V2_20260919 -->
### Return/Void search options

The **Find Original Invoice** box accepts:

- scan the product barcode;
- enter all or part of the invoice number;
- enter all or part of the product name.

WineShopPOS uses the search only to find candidate invoices. The cashier or
manager must still select the correct invoice before a return or void is submitted.
<!-- /RETURN_VOID_LOOKUP_V2_20260919 -->

<!-- CHECKOUT_SHIFT_FINANCIAL_HARDENING_20260919 -->
### Terminal-safe checkout, shifts and financial day close

Each POS browser has a stable terminal identity. Start each India business date
with **Start Today's Shift** and the physical opening cash.

An older shift can remain **CLOSE_REQUIRED** for reconciliation. It is kept
visible and is not silently reused as today's cash drawer.

If a checkout becomes **UNKNOWN**, do not repeat payment. Resolve the same
checkout identity first. Logout and shop switching are blocked while checkout
status is SUBMITTING/UNKNOWN.

Manager/Admin can review financial-day completeness and use:

`OPEN -> CLOSING -> RECONCILED -> FINAL`

A FINAL day is an immutable financial version. A later legitimate change requires
an explicit FINAL amendment with a reason.
<!-- /CHECKOUT_SHIFT_FINANCIAL_HARDENING_20260919 -->

<!-- HISTORICAL_CLOSE_REQUIRED_UI_20260919 -->
### Closing a historical CLOSE_REQUIRED shift

In **Shift & Day Close → Shift History**, a historical `CLOSE_REQUIRED` shift now
shows **Historical Actual Cash** and **Request Reconciliation Close** for the
owning cashier or Manager/Admin.

Enter the real physical cash count that belonged to that old drawer and submit
the reconciliation close. The shift moves to `CLOSE_REQUESTED`. Manager/Admin
then reviews Expected Cash, Actual Cash and Difference and selects **Approve
Close** to move the shift to `CLOSED`.

Do not copy Expected Cash into Actual Cash unless that is genuinely the physical
count. If the historical physical count is no longer known, do not guess.
<!-- /HISTORICAL_CLOSE_REQUIRED_UI_20260919 -->

<!-- SHIFT_CLOSING_CASH_POLICY_SIMPLE_DAY_CLOSE_20260919 -->
### Closing cash: Mandatory or Optional

On **Shift & Day Close**, Owner/Admin can control **Closing cash count**:

- **Mandatory** — cashier must enter the physical cash count before requesting close.
- **Optional** — cashier may request close with the closing cash field blank.

Expected Cash is always calculated by WineShopPOS. If closing cash is Optional
and left blank, Actual Cash and Difference remain blank; WineShopPOS does not
invent a zero balance.

Managers/Admins still approve the close request.

### Midnight shift behavior

At 12:00 AM India time, WineShopPOS automatically switches an unfinished shift
out of OPEN. The UI shows **Ended at midnight · Cash not counted**. The database
keeps this as `CLOSE_REQUIRED` so the missing cash count remains explicit instead
of being invented.

### Simple Business Day Close

Manager/Admin uses one **Close Business Day** action for a completed business
date. WineShopPOS checks shifts, transaction uncertainty, pending returns,
offline sales, terminal completeness, payment gap and stock exceptions before
locking the day.
<!-- /SHIFT_CLOSING_CASH_POLICY_SIMPLE_DAY_CLOSE_20260919 -->

<!-- SIMPLE_SHIFT_DAY_CLOSE_UX_20260919 -->
### Simple Shift screen

The Shift screen is only for cashier shift work:

1. Start Shift.
2. Enter Closing Cash only when Closing Cash Check is ON.
3. Close Shift.
4. Manager/Admin approves the close.
5. Review previous shifts in Shift History.

If a shift reaches India midnight without closing, it is shown as
**Ended at midnight · Cash not counted**.

### Closing Cash Check

Owner/Admin manages **Closing Cash Check: ON/OFF** under
**Settings → Shop Settings → Shift Closing**.

### Close Business Day

Manager/Admin closes the whole shop business day under
**Day & Staff → Daily Closing**. The screen shows one
**Close Business Day** button and plain-language checks.
Technical accounting states remain internal.
<!-- /SIMPLE_SHIFT_DAY_CLOSE_UX_20260919 -->

<!-- AUTOMATIC_DAILY_CLOSE_UI_20260919 -->
### Automatic midnight and daily closing

At 12:00 AM India time, the old shift stops automatically.

If **Closing Cash Check is OFF**, the shift closes with **Cash not counted**.
If the check is ON and cash was not entered, the old shift can require later
reconciliation, but it does not block starting the new day's shift.

The owner does not need to press a daily financial-close button. WineShopPOS
closes clean completed days automatically. Use **Reports → Daily Closing** only
to see status or issues that need attention.
<!-- /AUTOMATIC_DAILY_CLOSE_UI_20260919 -->

<!-- DAILY_CLOSING_OPERATIONS_20260920 -->
### Daily Closing Status

Open **Day & Staff → Daily Closing** to view completed-day automatic closing
status. It is not a reporting/compliance function.

Normal clean days close automatically. Use this page only if WineShopPOS shows
an end-of-day issue that needs attention.
<!-- /DAILY_CLOSING_OPERATIONS_20260920 -->

## DEV preview — simpler forms and actionable errors
In the DEV preview, Add/Edit Product shows essential fields before optional SKU, subcategory, alcohol percentage and image/online verification. Existing exact barcode matches show links to the existing product and (for new manual entry only) receiving more stock; no duplicate product is saved. In Stock In, compact receiving is the default. Show full spreadsheet restores the existing columns; Next Issue or Fix next required step takes you to the first outstanding header, product or financial check. Invoice charges and discounts are still editable and included in existing reconciliation. Expense reference is optional and expandable. A failed or uncertain expense or receipt must be checked in history before retrying. No automatic retry, approval, stock change or new AI service is introduced. Existing billing is unchanged. These DEV instructions do not describe a new PROD release.

### DEV preview: remaining forms and count guidance
SAKSH purchase drafts show core quantities and prices first. Show batch and expiry reveals optional fields; populated batch or expiry fields remain visible. Purchase notes and expected PO delivery date remain editable. Procurement receiving keeps invoice charges and discounts under an expandable section; their amounts still contribute to landed cost. Physical Stock Count offers Uncounted only; if any loaded count rows remain blank, Submit Count guides the operator to those rows without writing a submission. Explicit zero, final review and approval remain separate. If a count submission or approval is uncertain, refresh the session and inventory before repeating. Uncertain purchase orders are checked in order history before retrying. No additional AI or scheduled jobs.


## DEV: Luna (formerly SAKSH)
The assistant is named Luna in DEV. Say **Hey Luna** to wake it; **Hey Saksh** still works. PROD is unchanged.

### DEV environment indicator
The red QA / DEV · V5 · NOT PROD indicator is a narrow strip above the application rather than a floating badge. It does not cover the Normal app / Luna AI switch or other header controls. The production application does not display this DEV indicator.

### DEV login identity
The current V5 DEV host shows QA / DEV · NOT PROD on login and the application strip. The demo link additionally shows DEMO LOGIN. Demo is an account entry mode on DEV, not a separate deployment. Full DEV demo shops retain their isolated test inventory; disposable demo accounts reset their temporary data.

### DEV phone layout and demo trial
Active demo/trial access uses a compact banner with a close button, remembered for that user and expiry in the browser. Paid renewal and critical notices remain separate; the server still enforces expiry. On phones, navigation and header controls wrap, module tabs scroll, inventory is shown as stock cards, and Sell includes a View bill shortcut. Luna starts with conversations collapsed on small screens.

### DEV trial strip
The trial strip has a **Dismiss** button. It stays hidden on this browser until the expiry date changes. Dismissing it does not change the expiry or access.

### DEV full demo stock notifications
The isolated full DEV demo shop excludes stock-adjustment entries from the high-priority notification bell. Its initial 3,000 sample bottles generated 30 manual-adjustment records; these remain visible in inventory history and owner exception review. Other alert types and all ordinary DEV/production shop alerts remain unchanged.

### DEV adaptive Luna prompts
Four locally ranked suggestions reflect verified stock, current-day sales/purchases, recent normal-app module use and recoverable drafts. Activity categories are transient and account/shop scoped. No new AI calls, telemetry or automatic transactions. Resume opens a saved draft for review.

### Luna home background (DEV)
Luna settings → **Home background** offers **Animated ink (classic)** and **Plain background**. The background hides while Luna is working or listening.

### DEV command billing: microphone recovery and final review
Use Speak for continuous local command billing, with optional enhanced microphone and noisy-counter wake-prefix settings. If the microphone does not start within 15 seconds after local language readiness, listening stops, the draft remains available, and you can check permission/device and press Speak again. If an uncertain transcript is already waiting for review, stopping or interrupting later speech retains the available choices. Verify the current draft and explicitly Add to cart; checkout remains manual. This is command billing only, not automatic interpretation of cashier-customer conversations. Advanced local speech capabilities depend on the installed browser and language pack.

### DEV Luna: say the order naturally
In Luna Billing, press **Speak** and say the quantity and product in an ordinary sentence. These all work: "two Corona please", "give me two Corona and one Old Monk", "दो Corona देना", "मला दोन Corona पाहिजे". Say **one more** or **एक और** to add to the only item in the draft.

If the microphone writes a brand in Hindi letters or misspells it, such as कोरोना, किंग फिशर or "blender sprike", Luna adds the line and shows the products that sound like it. Choose the right one once. Tick **Remember** before choosing, and Luna will use that name for the whole shop from then on. Luna never picks a product by sound on its own. If you ask for something the shop does not sell, Luna may show a product that sounds similar. Remove that line. In a noisy shop Luna misses more orders, so speak close to the microphone.

Always say a quantity. If a sentence has words that are not part of an order, for example "put six Tuborg in the fridge", Luna adds nothing. With a draft open, it keeps the items and asks you to repeat, or to choose **Keep previous draft**. Check the draft before **Add to cart**.

### DEV conversational billing foundation — counter chatter
While an active voice bill has items, standalone acknowledgements and generic price questions (for example, okay, yes, how much, कितना हुआ, किती झाले) leave the draft unchanged. Luna shows the answer to price, total and stock questions on screen (see below). It does not speak the answer or use AI. Product-bearing questions, stock shortages, mixed instructions and ambiguous corrections are not treated as harmless chatter. Continue with explicit quantity/product corrections and review Add to cart manually. This is not speaker identification or full ambient conversation billing.

A standalone repeat of the same uniquely matched product and quantity in the current voice bill now requires clarification rather than automatically doubling the line. Say **add two [product]** to explicitly request extra items, or choose **Keep previous draft** to ignore the repeat. Different quantities and compound instructions retain existing semantics. This protects against a common cashier echo; it does not identify the speaker or deduplicate all conversations.

When a named item is reported unavailable during local billing (for example, "Tuborg is not available", "Tuborg नहीं है", or "Tuborg नाही"), Luna keeps the existing draft and requests clarification. If it uniquely matches a draft item, Luna suggests the existing **remove all [product]** or **replace [product] with [replacement]** commands. Review the corrected draft before transferring it to the cart. A spoken shortage does not update recorded stock or select a substitute automatically.

The settings panel closes when the local Hey Luna microphone is enabled or stopped from its settings button, so the normal microphone control remains accessible. This does not change microphone permissions or recognition mode.

During active Luna billing, ask **what is the price of [product]** for a uniquely matched current catalogue price, or **what is the total** for the verified draft total. Hindi and Marathi price and total patterns are also supported. A generic item-price question needs a single draft row or an explicit product name. Replies appear as text, never change quantities or stock, and make no model calls. Mixed commands are not treated as price-only questions.

During active billing, ask **is [product] available**, **stock of [product]**, or supported Hindi/Marathi stock questions for the current shop inventory snapshot. An absent inventory record is reported as unverified rather than zero. Luna identifies unconfirmed live synchronization; a snapshot is not a reservation or guarantee of availability. Stock enquiries do not modify the bill, inventory, cart or order, and make no model calls. A statement that a product is unavailable still requires explicit draft correction.

### DEV Luna: hearing in Microsoft Edge, and reply voice
Edge cannot turn speech into text by itself, and Chrome may offer Hindi only. If Luna cannot hear, open Luna settings while the microphone is off and choose under **How Speak hears**:

- **This browser**: what Luna used until now. It works in Chrome if the language pack is there.
- **Free model on this PC**: works in Edge, costs nothing and has no daily limit. What you say stays on this PC. The first time you press **Speak**, it downloads 197 MB and keeps it on this PC, so use a good connection. After opening Luna again, the first **Speak** takes some seconds, on an older PC up to a minute. It knows your own products and understands orders, prices, stock questions, bill changes and opening pages, in Hindi, Marathi and English. When it is not sure, Luna shows two choices and waits for you.
- **Online with Groq**: works in Edge. While you use Speak, what you say is sent to an online service (Groq) to become text, so you accept a message first. Silence is not sent and Luna does not store recordings, but anyone near the microphone may be heard. It uses the free Groq limit and stops after 3,000 spoken lines in a day.

The choice is saved on each PC. The microphone still stops by itself as before: Luna does not listen all the time. Waiting for Hey Luna always uses the browser's own hearing.

Say "undo" to take back the last change. Check the draft before **Add to cart**, as always. If the shop is loud, speak close to the microphone.

With **This browser**, if Indian English or Marathi is not available, Luna listens in Hindi and says so. Spoken replies use the most natural voice installed.

### DEV Luna: this shop's own free AI account
Luna asks a free online AI only when it does not understand a sentence by itself, and for app help. Billing, prices, stock and Speak do not need it. All shops share one free AI until a shop connects its own account. With its own account a shop gets its own free questions, about 50 a day, and other shops cannot use them up.

The one-time Windows package sets this up, once for each shop:

1. Install the app with the package (Account → About → **Install WineShopPOS on Windows**) and sign in as the shop's Admin.
2. The page of OpenRouter, the free AI service, opens by itself after a few seconds. **Skip for now** goes straight to the app.
3. Sign in there, or create an account, with the shop's own email, and approve Luna. OpenRouter asks for this approval itself, so the app cannot give it for you.
4. The app says "Connected". Press **Open WineShopPOS**.

If the shop already has the app, or skipped this step: open Luna settings → **This shop's own free AI account** and press **Connect free AI account**. It opens the same step in a new tab, and your open bill stays.

From then on Luna uses the shop's own account first, on all PCs and phones of the shop. It asks for free models only. When the free questions of the day are used up, or the account does not answer, Luna uses the shared free AI. **Test OpenRouter (free)** in Luna settings checks the shop's own account if there is one.

The key to the account is stored encrypted on the server and is never shown in the app. **Disconnect** removes it from Luna. To remove the key completely, also delete it on openrouter.ai under Settings, Keys. Only the shop's admin can connect or disconnect.

### DEV: Counter Mic (always-on microphone)
Settings → **Printers, Scanners & Cameras** → **Counter Mic** is a trial screen for a microphone that stays on at the counter. It listens to the customer and the cashier and lists the order it understood. **It cannot open, change or save a bill**, and it is not part of Luna.

The top bar shows whether the microphone is on and moves its level bars when someone speaks. **Current order** lists each bottle with its quantity. **This session** shows how many orders you marked correct and the last five of them.

1. Press **Start listening** and allow the microphone. The first start downloads about 200 MB and keeps it on this PC, so use a good connection.
2. Serve customers as usual, in Hindi, Marathi or English. Repeat each order aloud, for example "दो Tuborg strong". A line heard twice is much safer than a line heard once.
   - Two kinds of one brand become two lines: "दो किंगफिशर स्ट्रॉन्ग एक अल्ट्रा".
   - A dozen counts as 12 bottles. A case is shown as "1 case", because cases hold different numbers of bottles.
   - Prices ("दो सौ का है") are not taken as quantities.
   - Customers can change their mind: "टुबोर्ग नहीं", "तीन कर दो" or "एक और टुबोर्ग".
3. A line marked **Not sure** needs to be repeated. Do not count on it.
4. After each customer press **Order is correct**, **Not correct** or **Not a customer**. After **Not correct**, write what was actually ordered and press **Save and next customer**. The next customer starts empty.
5. **Download report** keeps the words it heard and your marks in a file, to improve the microphone.

The sound is understood on this PC. It is not recorded and not sent anywhere, and it costs nothing. Tell staff that the microphone is on. Press **Stop** or leave the page to switch it off.

It is a trial. In tests with computer voices it got about 9 of 10 customers fully right in light shop noise and about 2 of 3 when other people were talking loudly nearby. Real customers and your own microphone have not been tested yet. If the page says the PC is some seconds behind, wait before you judge the customer.
