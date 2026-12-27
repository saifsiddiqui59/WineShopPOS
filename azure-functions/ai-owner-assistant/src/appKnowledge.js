const USER_MANUAL_REFERENCE = {
  title: "WineShopPOS User Manual — Master Reconsolidation",
  app_route: "/help",
  public_path: "/manual/WineShopPOS_User_Manual.md",
  canonical_repo_path: "docs/manual/WineShopPOS_User_Manual_Master_Reconsolidation.md",
  note: "For complete instructions, open Help & Manual in WineShopPOS."
};

const TOPICS = [
  {id:"dev_environment_strip",title:"DEV indicator and mode switch",route:"/saksh",area:"Luna",roles:["ADMIN"],keywords:["qa badge","dev badge","normal app","luna switch"],summary:"The DEV indicator is a non-overlapping strip above the application. Use Normal app or Luna AI in the header to switch modes.",steps:["Use the Normal app button to exit Luna.","Use Luna AI in the normal application to return."],cautions:["DEV indicator is not rendered in PROD."]},
  {id:"dev_counter_chatter",title:"Luna counter chatter guard (DEV)",route:"/saksh",area:"Luna",roles:["ADMIN","MANAGER","CASHIER"],keywords:["counter chatter","okay","price question","conversation billing"],summary:"Standalone acknowledgements leave an active voice bill unchanged. Read-only local price and stock questions show a catalogue unit price, verified draft total or current shop stock snapshot without modifying the draft. An exact standalone repeated product and quantity requires clarification rather than automatically doubling it. A named unavailable product preserves the draft and prompts an explicit removal or replacement.",steps:["Say add followed by quantity and product for extra items, or choose Keep previous draft if a repeated order was only a confirmation.","For an unavailable item, say remove all followed by the exact draft product or replace the draft product with the exact replacement.","Ask what is the price of followed by an exact product, or what is the total for the draft amount.","Ask is followed by the product name and available for a stock snapshot. Missing stock records are unverified, not zero.","Review the current draft before Add to cart."],cautions:["No automatic checkout, stock adjustment, substitution, speaker identification, spoken price answer or new AI requests. Mixed and uncertain speech still needs review."]},
  {id:"dev_natural_speak",title:"Say the order naturally to Luna (DEV)",route:"/saksh",area:"Luna",roles:["ADMIN"],keywords:["speak","two corona please","natural sentence","hindi order","marathi order","hindi brand name","luna does not understand"],summary:"Speak accepts ordinary order sentences in English, Hindi and Marathi, such as two Corona please, दो Corona देना or मला दोन Corona पाहिजे. A brand heard in Hindi letters, or split or misspelled by the microphone (किंग फिशर, blender sprike), is added as a line that needs a product choice.",steps:["Open Luna Billing and press Speak.","Say a quantity and product, for example give me two Corona and one Old Monk.","If a line asks for a product, tick Remember and choose it once. The name then works for the whole shop.","Check the draft, then Add to cart."],cautions:["Always say a quantity. Sentences with other words add nothing; with a draft open, repeat the order or choose Keep previous draft.","Luna never chooses a product by sound on its own and never completes a sale.","For something the shop does not sell, Luna may show a product that sounds similar; remove that line. Noise makes Luna miss more orders, so speak close to the microphone."]},
  {id:"dev_online_hearing",title:"How Luna's Speak hears: this browser, free model on the PC, or Groq (DEV)",route:"/saksh",area:"Luna",roles:["ADMIN"],keywords:["online hearing","free model on this pc","how speak hears","edge microphone","luna cannot hear","groq speech","groq limit","speak not working"],summary:"Edge cannot turn speech into text by itself. Luna settings has How Speak hears with three choices: This browser, Free model on this PC (works in Edge, free, no daily limit, speech stays on the PC) and Online with Groq (works in Edge, sends speech to Groq, uses the free Groq limit).",steps:["Stop the microphone and open Luna settings.","Under How Speak hears choose Free model on this PC, or Online with Groq and accept the message.","Press Speak. The free model downloads 197 MB the first time and stays on the PC. Later starts take some seconds, on an older PC up to a minute.","Say an order, a price or stock question, a bill change or a page to open. If Luna shows two choices, pick the right one. Check the draft before Add to cart."],cautions:["The choice is saved on each PC. The free model also understands Hindi, Marathi and English product names from this shop's own list.","With Groq, speech near the microphone is sent out while Speak is on. Luna stores no recordings.","Tested with computer voices only. In a loud shop speak close to the microphone.","Luna does not listen all the time and does not follow customer conversations. Waiting for Hey Luna uses the browser's own hearing."]},
  {id:"dev_shop_ai_account",title:"This shop's own free AI account for Luna (DEV)",route:"/saksh",area:"Luna",roles:["ADMIN"],keywords:["free ai account","own ai account","connect openrouter","openrouter","ai limit","free limit","ai token","api key","disconnect ai","one time package","windows package","install"],summary:"All shops share one free AI until a shop has its own free OpenRouter account. The one-time Windows package sets it up: after it, the approval page opens by itself when the shop's Admin signs in. The shop then has its own free questions, about 50 a day, and Luna uses free models only. Billing, prices, stock and Speak do not need this AI.",steps:["Install the app with the one-time package from Account, About, Install WineShopPOS on Windows, and sign in as the shop's Admin.","The page of OpenRouter opens by itself after a few seconds. Sign in or create an account there with the shop's own email, and approve Luna. This approval cannot be skipped for an own account.","When the app says Connected, press Open WineShopPOS. It works on all PCs and phones of the shop.","If the app is already installed or the step was skipped, open Luna settings, This shop's own free AI account, and press Connect free AI account."],cautions:["When the day's free questions are used up or the account does not answer, Luna uses the shared free AI.","The key is stored encrypted on the server and never shown. Disconnect removes it from Luna; also delete it on openrouter.ai under Settings, Keys.","Only the shop's admin can connect or disconnect."]},
  {id:"dev_counter_mic_test",title:"Counter Mic, always-on microphone trial (DEV)",route:"/admin/hardware/counter-mic",area:"Settings",roles:["ADMIN"],keywords:["counter mic","counter mic test","always on mic","continuous microphone","listen to customer","automatic bill from conversation","counter microphone"],summary:"A trial screen for a microphone that stays on at the counter, understands Hindi, Marathi and English orders on the PC and lists the order it heard. It cannot open, change or save a bill and is not part of Luna.",steps:["Open Settings, then Printers, Scanners & Cameras, then Counter Mic.","Press Start listening and allow the microphone. The first start downloads about 200 MB and keeps it on this PC.","Serve customers as usual and repeat each order aloud. A line marked Not sure needs to be repeated.","It understands two kinds of one brand, dozens (12 bottles), cases (shown as 1 case), prices that are not quantities, and changes such as no Tuborg, make it three or one more.","After each customer press Order is correct, Not correct or Not a customer. After Not correct, write what was actually ordered and press Save and next customer.","This session shows how many orders were marked correct. Press Download report to keep the words it heard and the marks. Press Stop to switch the microphone off."],cautions:["Trial only: about 9 of 10 customers right in light noise and 2 of 3 in loud noise, with computer voices. Real customers have not been tested.","The sound is not recorded or sent anywhere. Tell staff that the microphone is on.","Bills are still made on the billing screen."]},
  {id:"dev_command_billing_recovery",title:"Luna local command billing recovery (DEV)",route:"/saksh",area:"Luna",roles:["ADMIN"],keywords:["microphone did not start","voice billing","speech review","speak","microphone recovery"],summary:"Local command billing preserves the draft if the microphone fails to start or speech is interrupted. Existing uncertain transcript choices remain available.",steps:["Press Speak and allow local microphone access. Enabling Hey Luna from settings closes the panel so Stop listening stays accessible.","If startup times out, check device and browser permissions and press Speak again.","Review unresolved speech choices and confirm Add to cart only when correct."],cautions:["No automatic checkout, no new paid speech API, and no ambient conversation billing. Browser local language support varies."]},
  {id:"dev_luna_auto",title:"Luna original home appearance (DEV)",route:"/saksh",area:"Luna",roles:["ADMIN","MANAGER","CASHIER"],keywords:["luna","hey luna","home background","animated ink","plain background"],summary:"Luna uses the original animated ink home. The plain background remains optional; former brewery preferences use ink.",steps:["Open Luna AI.","Open Luna settings and choose Animated ink (classic) or Plain background.","Say Hey Luna if local wake recognition is enabled."],cautions:["The old Hey Saksh wake phrase remains compatible. Avatar and brewery experiments are suspended. PROD is unchanged."]},
  {id:"dev_concierge_preview",title:"Retired Luna avatar and brewery experiments (DEV)",route:"/saksh",area:"Luna",roles:["ADMIN","MANAGER"],keywords:["wine concierge","avatar","concierge animation","local concierge model","brewery"],summary:"Avatar and brewery experiments are suspended. The original animated ink or plain home is available instead.",steps:["Open Luna settings to choose the home background."],cautions:["No automatic 3D asset generation or loading. Do not resume experiments without owner approval."]},
  {id:"dev_compact_forms",title:"DEV preview: simple forms and fix next issue",route:"/purchasing/receive",area:"Stock In / Products / Expenses",roles:["ADMIN","MANAGER"],keywords:["compact view","full spreadsheet","fix next required step","duplicate barcode","payment reference"],summary:"DEV preview exposes essential fields first and reuses the existing validations. PROD availability is not assumed.",steps:["Show full spreadsheet for barcode, batch, size, MRP and unit cost.","Use Next Issue or Fix next required step to navigate to the outstanding check.","For a registered barcode open the existing product; receive stock through existing receiving controls.","For uncertain expense, receipt or purchase order check history before retrying. In physical stock count use Uncounted only and enter an explicit zero only when the product is physically absent. Optional batch, expiry and delivery fields can be expanded."],cautions:["No validation is bypassed. Do not retry uncertain transactions blindly. This guidance applies only to DEV preview until promoted."]},
  {
    id: "user_manual",
    title: "Open the WineShopPOS User Manual",
    route: "/help",
    area: "Help & Manual",
    roles: ["ADMIN","MANAGER","CASHIER"],
    keywords: ["manual","user manual","help","documentation","guide","instructions"],
    summary: "Open Help & Manual for the current WineShopPOS user guide (updated December 2026).",
    steps: ["Open Help & Manual from the main navigation.", "Open the full User Manual."],
    cautions: ["Role and shop authorization still control available actions."]
  },
  {
    id: "login_access_status",
    title: "Understand login account status messages",
    route: "/login",
    area: "Login & Access",
    roles: ["ADMIN","MANAGER","CASHIER"],
    keywords: ["account disabled","shop access suspended","unable to verify account","jwt issued at future","login refresh","cannot login"],
    summary: "WineShopPOS separates verified disabled/suspended states from temporary account-verification failures.",
    steps: [
      "Account Disabled means the verified profile is explicitly inactive.",
      "Shop Access Suspended means verified shop access is explicitly disallowed.",
      "Temporary authorization verification failures are retried before an error is shown.",
      "A valid active user should not need a browser refresh after login."
    ],
    cautions: ["Do not describe a transient verification failure as a disabled account."]
  },
  {
    id: "receive_bulk_inventory",
    title: "Receive multiple / bulk inventory lines",
    route: "/purchasing/receive",
    area: "Stock In → Receive Stock",
    roles: ["ADMIN","MANAGER"],
    keywords: ["bulk inventory","bulk stock","receive stock","add inventory","multiple products","purchase receipt","grn","goods receipt"],
    summary: "Use controlled purchase receipt with multiple product lines. Do not directly edit inventory for normal incoming stock.",
    steps: [
      "Open Stock In → Receive Stock.",
      "Select supplier and invoice details.",
      "Add all product lines required for the receipt.",
      "Confirm cases, bottles per case, loose bottles and final bottle quantity.",
      "Review purchase price, optional batch/expiry and landed-cost adjustments.",
      "Confirm receipt so WineShopPOS posts stock transactionally."
    ],
    cautions: [
      "There is no recommendation to bypass the purchase receipt workflow with arbitrary direct inventory edits.",
      "For invoice extraction, use Invoice OCR in Purchase Intelligence."
    ]
  },
  {
    id: "invoice_ocr",
    title: "Receive supplier invoice with OCR",
    route: "/purchasing/ocr",
    area: "Stock In → Scan Invoice Photo",
    roles: ["ADMIN","MANAGER"],
    keywords: ["ocr","invoice scan","scan invoice","supplier invoice","invoice image","invoice pdf","product alias","unmatched product"],
    summary: "OCR is review-first. Every extracted line must resolve to a product before receipt.",
    steps: [
      "Open Stock In → Scan Invoice Photo.",
      "Review each extracted description and quantity interpretation.",
      "Strong matches may be preselected; verify them.",
      "For uncertain/unmatched lines choose Select Existing Product or Create New Product.",
      "Confirm the mapping so the invoice description can be reused as a product alias.",
      "Confirm cases, bottles/case, loose bottles and final bottle quantity.",
      "Continue to controlled Receive Stock."
    ],
    cautions: ["Unresolved OCR lines must not post inventory."]
  },
  {
    id: "invoice_inbox_workflow",
    title: "Understand Invoice Inbox statuses and actions",
    route: "/purchasing/invoices",
    area: "Stock In → Saved Invoices",
    roles: ["ADMIN","MANAGER"],
    keywords: ["invoice inbox","resume draft","resume review","continue receive stock","cancel review","completed invoice","received invoice","ready for stock","needs review","reopen review"],
    summary: "Invoice Inbox uses shop-friendly labels while preserving the database workflow underneath.",
    steps: [
      "Needs Review means OCR/human checking is still required.",
      "Ready for Stock means review is complete; use Continue Receive Stock.",
      "Completed means the invoice is linked to a received purchase; use View Receipt and View Original.",
      "Resume Review returns to a saved OCR review. Continue Receive Stock returns to a saved receiving draft.",
      "Cancel Review closes only the review. The original invoice remains stored and inventory is not changed.",
      "Use Reopen Review to continue a cancelled review that has not been received."
    ],
    cautions: [
      "A received/completed invoice cannot be cancelled through the review workflow.",
      "Cancelling a review is not deletion and does not reverse inventory.",
      "Confirmed duplicates must not be received again."
    ]
  },
  {
    id: "add_product",
    title: "Add a new product",
    route: "/products/new",
    area: "Products → New Product",
    roles: ["ADMIN","MANAGER"],
    keywords: ["add product","new product","create product","new barcode","product master","barcode product"],
    summary: "Create the product master first when an item is not already in the shop catalog.",
    steps: [
      "Open Products → New Product.",
      "Enter barcode/SKU, product identity, category and commercial fields.",
      "Save the product.",
      "Use Stock In → Receive Stock for incoming stock quantity."
    ],
    cautions: ["Creating a product master is different from receiving inventory."]
  },
  {
    id: "stock_ageing_fifo",
    title: "View stock ageing and FIFO rotation",
    route: "/reports/stock-health",
    area: "Reports & Insights → Stock Health",
    roles: ["ADMIN","MANAGER"],
    keywords: ["ageing","aging","fifo","old stock","stock age","receipt lot","batch age","old inventory"],
    summary: "Receipt-lot based ageing and FIFO analytical rotation are available for tracked V2 receipts.",
    steps: [
      "Open Reports & Insights → Stock Health.",
      "Review receipt-based ageing buckets and tracked lots.",
      "Use the FIFO rotation view to see oldest remaining tracked receipt lots first."
    ],
    cautions: ["Legacy/opening stock without a tracked V2 receipt can appear UNTRACKED rather than receiving a fake age."]
  },
  {
    id: "stock_history",
    title: "View old stock / product movement history",
    route: "/inventory",
    area: "Stock → Current Stock",
    roles: ["ADMIN","MANAGER"],
    keywords: ["history","old data","stock history","movement history","how old","previous stock","past inventory","730"],
    summary: "Use inventory movement/history views for retained production records. The Owner AI stock-history tool accepts a maximum query window of 730 days.",
    steps: [
      "Open Inventory for product and movement history.",
      "Use the available product/date filters.",
      "For AI stock-history questions, identify the product by name, SKU or barcode."
    ],
    cautions: [
      "The 730-day value is the AI tool query cap, not a promise that every record exists for 730 days.",
      "Availability depends on retained production records; deleted or never-retained data cannot be recovered by AI."
    ]
  },
  {
    id: "sales_history",
    title: "View sales and past bills",
    route: "/pos/sales",
    area: "Sell → Bills",
    roles: ["ADMIN","MANAGER","CASHIER"],
    keywords: ["sales history","old bill","past bill","invoice history","previous sales","find invoice","sales data"],
    summary: "Use Sell → Bills for retained bills and sale details.",
    steps: ["Open Sell → Bills.", "Use available filters/search.", "Open a sale to view bill details and receipt."]
  },
  {
    id: "add_user",
    title: "Add or manage a user",
    route: "/admin/users",
    area: "Settings → Users",
    roles: ["ADMIN"],
    keywords: ["add user","new user","invite user","create cashier","create manager","employee login","user management"],
    summary: "User creation/membership management is an ADMIN workflow.",
    steps: [
      "Open Settings → Users.",
      "Create/invite the user using the available workflow.",
      "Assign the intended shop membership and role.",
      "Verify the user's access with the intended role."
    ],
    cautions: ["Do not share another person's login. CASHIER/MANAGER cannot grant themselves ADMIN access."]
  },
  {
    id: "roles_access",
    title: "Understand roles and shop access",
    route: "/admin/access",
    area: "Settings → Role Permissions",
    roles: ["ADMIN"],
    keywords: ["role","permission","admin","manager","cashier","access","shop access","membership"],
    summary: "WineShopPOS uses ADMIN, MANAGER and CASHIER roles with shop membership authorization.",
    steps: ["Open Settings → Role Permissions.", "Review memberships and assigned roles.", "Use least-privilege access appropriate to the employee."]
  },
  {
    id: "stock_count",
    title: "Perform physical stock count",
    route: "/inventory/count",
    area: "Stock → Physical Count",
    roles: ["ADMIN","MANAGER"],
    keywords: ["stock count","physical count","inventory count","count bottles","stock take","stocktake"],
    summary: "Use the controlled stock-count workflow rather than direct stock edits.",
    steps: ["Open Stock → Physical Count.", "Create/open the count.", "Enter physical quantities.", "Submit for the configured approval/reconciliation workflow."]
  },
  {
    id: "stock_transfer",
    title: "Transfer stock between shops",
    route: "/inventory/transfers",
    area: "Stock → Shop-to-Shop Transfer",
    roles: ["ADMIN","MANAGER"],
    keywords: ["transfer","stock transfer","move stock","another shop","shop transfer","in transit"],
    summary: "Advanced transfer follows a controlled lifecycle.",
    steps: [
      "Open Stock → Shop-to-Shop Transfer.",
      "Create/request the transfer.",
      "Follow the available status actions through approval, dispatch, transit and receipt."
    ],
    cautions: ["Lifecycle: REQUESTED → APPROVED → DISPATCHED → IN_TRANSIT → RECEIVED → COMPLETED."]
  },
  {
    id: "approvals",
    title: "Review pending approvals",
    route: "/operations/approvals",
    area: "Day & Staff → Waiting for Approval",
    roles: ["ADMIN","MANAGER"],
    keywords: ["approval","approve","reject","price override","purchase order approval","return approval"],
    summary: "Approval Center centralizes sensitive operational requests.",
    steps: ["Open Day & Staff → Waiting for Approval.", "Review request detail/reason.", "Approve or reject using the available action."]
  },
  {
    id: "discount_override",
    title: "Discount or item-price override at POS",
    route: "/pos",
    area: "Sell → Billing",
    roles: ["ADMIN","MANAGER","CASHIER"],
    keywords: ["discount","price override","change price","manager approval","override reason"],
    summary: "A discount needs a reason but no manager approval. A cashier's item-price change needs approval.",
    steps: [
      "Build the bill in POS.",
      "Enter the required discount or item price.",
      "Select a standardized reason.",
      "For a discount only, complete the sale. No approval is needed.",
      "If a cashier changed an item price, request approval; Manager/Admin reviews it in Day & Staff → Waiting for Approval.",
      "Complete the price-changed sale after approval."
    ],
    cautions: ["Changing controlled pricing after approval requires a new approval."]
  },
  {
    id: "unresolved_or_unsaved_bill",
    title: "Unresolved checkout or offline sale not saved",
    route: "/pos",
    area: "Sell → Billing",
    roles: ["ADMIN","MANAGER","CASHIER"],
    keywords: ["retry same checkout","unresolved checkout","previous checkout","not saved on this device","offline sale","internet dropped","double bill","billed twice","cannot close shift"],
    summary: "An unresolved checkout stays on hold so one payment cannot become two bills. Offline sales show as saved only after this device has stored them.",
    steps: [
      "If a previous checkout is unresolved, do not take payment again or re-enter the bill.",
      "When the internet is back, select Retry Same Checkout.",
      "If you see 'Sale was NOT saved on this device', the bill is still open: try again before serving the next customer.",
      "If Close Shift says offline bills could not be read, reload the page and try again."
    ],
    cautions: ["Never clear browser data while offline sales are waiting in Sell → Offline Bills."]
  },
  {
    id: "customer_rewards",
    title: "Loyalty, coupon, store credit and gift voucher",
    route: "/pos/customers",
    area: "Sell → Customer Credit",
    roles: ["ADMIN","MANAGER"],
    keywords: ["loyalty","points","coupon","promotion","promo","gift voucher","voucher","store credit","customer rewards"],
    summary: "Customer commercial benefits are managed by authorized roles and revalidated during checkout.",
    steps: [
      "Use Sell → Customer Credit to manage promotions, loyalty adjustments, store credit or gift vouchers.",
      "At POS select the customer where required.",
      "Enter/preview the applicable benefit.",
      "Complete checkout; the database revalidates balances and eligibility."
    ]
  },
  {
    id: "accountant_export",
    title: "Export accountant / Tally-ready ledger",
    route: "/reports",
    area: "Reports & Insights → Reports & Downloads",
    roles: ["ADMIN","MANAGER"],
    keywords: ["tally","accountant","export ledger","accounting export","csv","debit credit","voucher"],
    summary: "Reports provides a balanced ledger-oriented CSV for accountant/Tally mapping.",
    steps: ["Open Reports & Exports.", "Choose From/To dates.", "Select Export Accountant / Tally-ready Ledger.", "Give the file to the accountant for final ledger-name/import mapping."],
    cautions: ["WineShopPOS does not claim one universal one-click Tally import configuration."]
  },
  {
    id: "supplier_score_purchase_coach",
    title: "Supplier score and Purchase Coach",
    route: "/reports/supplier-trends",
    area: "Reports & Insights → Supplier & Cost Trends",
    roles: ["ADMIN","MANAGER"],
    keywords: ["supplier score","supplier performance","purchase coach","reorder","overstock","margin risk","no movement","best supplier"],
    summary: "Purchase Intelligence combines supplier evidence and stock/demand signals for decision support.",
    steps: ["Open Reports & Insights → Supplier & Cost Trends.", "Review Supplier Performance Score.", "Review Purchase Coach flags such as REORDER, NO_MOVEMENT, OVERSTOCK and MARGIN_RISK."]
  },
  {
    id: "leakage_shield",
    title: "Review Leakage Shield exceptions",
    route: "/owner/exceptions",
    area: "Owner Center → Losses & Red Flags",
    roles: ["ADMIN"],
    keywords: ["leakage","loss","exception","fraud","unusual discount","cash variance","audit exception"],
    summary: "Leakage Shield surfaces neutral review signals; it does not accuse employees.",
    steps: ["Open Owner Center → Losses & Red Flags.", "Review severity/type/amount/context.", "Open the linked source record before taking action."]
  },
  {
    id: "scanner_printer",
    title: "Set up barcode scanner or receipt printer",
    route: "/admin/hardware",
    area: "Settings → Printers, Scanners & Cameras",
    roles: ["ADMIN"],
    keywords: ["scanner","barcode scanner","printer","receipt printer","80mm","58mm","hardware"],
    summary: "Hardware setup and diagnostics are under Settings → Printers, Scanners & Cameras.",
    steps: ["Open Settings → Printers, Scanners & Cameras.", "Use Scanner Test for barcode input.", "Use Printer setup/test for receipt printing."]
  },
  {
    id: "backup_audit",
    title: "Backup and audit history",
    route: "/admin/audit",
    area: "Settings",
    roles: ["ADMIN"],
    keywords: ["backup","audit","activity log","who changed","security history","audit history","restore","data lost","old logs"],
    summary: "The shop is backed up automatically every night at about 1:30 AM to private storage in India, and each copy is test-restored. Nightly copies are kept 30 days, monthly copies 8 years. Change History and accounting entries show the last 2 months; older ones are kept in backup storage. Bills, purchases, stock and reports keep all dates.",
    steps: ["Use Settings → Backup & Recovery to see the last good backup. A missed night also sends a Telegram message at about 10 AM.", "Restoring a backup is done by support. Export Operational Snapshot is a reference file only and cannot rebuild the shop.", "Use Settings → Change History for retained audit activity.", "In Change History, View JSON on an UPDATE shows only the fields that changed: old is the value before, new is the value after."]
  },
  {
    id: "ai_manager_changes",
    title: "Let AI Manager make a change (stock, price, expense, purchase order, message)",
    route: "/owner/ask",
    area: "Owner Center → AI Manager",
    roles: ["ADMIN"],
    keywords: ["ai manager","ai change","ai update stock","ai confirm","confirm card","ask ai to change","ai make purchase order","ai send telegram","ai expense"],
    summary: "Tell AI Manager what to change in plain words. It shows a card; nothing changes until you tap Confirm (and type the Telegram code for stock, prices, products, expenses and purchase orders).",
    steps: [
      "Open Owner Center → AI Manager.",
      "Type the change, for example \"Add 12 Old Monk\", \"3 Kingfisher broken\", \"Change Old Monk price to 430\", \"Electricity bill 2400 paid by UPI\", \"Make a PO for Sai from the planner\" or \"Send today's summary to my Telegram\".",
      "Check the card (before → after, items and totals).",
      "Tap Confirm. For stock, prices, products, expenses and purchase orders, type the 6-digit code sent to your Telegram and tap Apply change.",
      "Cards expire after 30 minutes. Purchase orders are saved as DRAFT and never sent automatically."
    ],
    cautions: ["AI Manager cannot do refunds, voids, payments, users/roles, shift closing or delete data."]
  },
  {
    id: "ai_approval_code",
    title: "AI Manager approval code on Telegram",
    route: "/owner/telegram",
    area: "Owner Center → Telegram Alerts",
    roles: ["ADMIN"],
    keywords: ["approval code","otp","6 digit code","verification code","approves ai changes","code not received","ai code"],
    summary: "Changes to stock, prices, products, expenses and purchase orders made through AI Manager need a 6-digit code sent to the approver Telegram chats.",
    steps: [
      "Open Owner Center → Telegram Alerts and tap Connect Telegram on your phone (your own chat approves automatically).",
      "To let another person approve, tick Approves AI changes on their chat. Existing approvers are told.",
      "On the AI Manager card tap Confirm, then type the code from Telegram and tap Apply change.",
      "The code is valid 5 minutes. Use Send new code if it expired. 5 wrong codes cancel the change."
    ],
    cautions: ["Suppliers can never approve changes.", "If no approver chat is connected, changes apply on Confirm without a code."]
  },
  {
    id: "purchase_planner",
    title: "Use the Purchase Planner (what to order and when)",
    route: "/purchasing/planner",
    area: "Stock In → What to Order",
    roles: ["ADMIN","MANAGER"],
    keywords: ["purchase planner","what to order","when to order","reorder","order now","stock will run out","order everything short","dry day","festival demand"],
    summary: "Stock today against the next 14 days of expected sales, with order quantity and order-by date per product, counting supplier delivery time, open POs, festivals, dry days and payday week.",
    steps: [
      "Open Stock In → What to Order.",
      "Review Order now, within 7 days, within 14 days and Later.",
      "Add a local dry day with Add dry day in Dry days & festivals.",
      "Use Order everything short to build a draft order, then share it on WhatsApp or Telegram."
    ],
    cautions: ["Planner numbers are forecasts from your sales history; check them before ordering."]
  },
  {
    id: "telegram_alerts",
    title: "Set up Telegram alerts, recipients and supplier orders",
    route: "/owner/telegram",
    area: "Owner Center → Telegram Alerts",
    roles: ["ADMIN"],
    keywords: ["telegram","telegram alerts","connect telegram","shift summary telegram","purchase summary telegram","invite supplier telegram","send message telegram"],
    summary: "Free automatic alerts and messages on Telegram: shift summaries, 9 AM purchase summary, messages and purchase orders to suppliers.",
    steps: [
      "Open Owner Center → Telegram Alerts.",
      "Tap Connect Telegram and press Start in Telegram on your phone.",
      "Add a person, group or supplier with an invite link; they tap it once.",
      "Choose per recipient: Shift summaries, 9 AM purchase summary, Approves AI changes.",
      "Use Send a message to message chosen recipients."
    ]
  },
  {
    id: "payroll",
    title: "Pay staff salaries and advances (Payroll)",
    route: "/operations/payroll",
    area: "Day & Staff → Payroll",
    roles: ["ADMIN"],
    keywords: ["payroll","salary","staff salary","advance","absence","payslip"],
    summary: "Staff salaries, absences and advances. Paid salary and advances are recorded as Salary expenses.",
    steps: ["Open Day & Staff → Payroll.", "Add staff with their monthly salary.", "Record absences and advances.", "Pay salary for the month and print the payslip."]
  },
  {
    id: "staff_performance",
    title: "See staff / cashier performance",
    route: "/operations/staff",
    area: "Day & Staff → Staff",
    roles: ["ADMIN"],
    keywords: ["staff performance","cashier performance","cashier sales","who sold","voids by cashier","cash difference by cashier"],
    summary: "Sales, returns, voids and cash differences per cashier for the selected dates.",
    steps: ["Open Day & Staff → Staff.", "Choose the dates.", "Review sales, returns, voids and cash difference for each cashier."]
  },
  {
    id: "invoice_profit",
    title: "See profit on every bill (Invoice Profit)",
    route: "/owner/invoice-profit",
    area: "Owner Center → Profit per Bill",
    roles: ["ADMIN"],
    keywords: ["invoice profit","bill profit","profit per bill","profit on invoice"],
    summary: "Profit on every invoice: net sale after bill discounts and approved returns, minus the cost of the items sold.",
    steps: ["Open Owner Center → Profit per Bill.", "Choose the dates.", "Open an invoice to see the items and their profit."]
  },
  {
    id: "excise_register",
    title: "Print the excise stock register (Maharashtra FL/BR-II)",
    route: "/reports/excise-register",
    area: "Reports & Insights → Excise Register",
    roles: ["ADMIN","MANAGER"],
    keywords: ["excise register","excise","fl br ii","stock register","bulk litres","brand wise register"],
    summary: "Brand- and pack-wise stock account in bottles and bulk litres, from your stock records.",
    steps: ["Open Reports & Insights → Excise Register.", "Choose the dates (daily or for the period).", "Print or export the register."]
  },
  {
    id: "vision_cctv",
    title: "See CCTV and counter alerts in WineShopPOS (Vision Checkout)",
    route: "/admin/hardware/cameras",
    area: "Settings → Printers, Scanners & Cameras → Cameras",
    roles: ["ADMIN"],
    keywords: ["cctv","camera","camera wall","vision checkout","no bill alert","counter watch","counter clips","camera offline"],
    summary: "Live CCTV inside the app through the camera relay on the billing PC, camera wall, no-bill and camera-offline alerts, and counter clips.",
    steps: [
      "Run the camera relay setup on the billing PC (one time).",
      "Open Settings → Printers, Scanners & Cameras → Cameras and add your cameras (Add all channels for a DVR).",
      "Open Camera wall to watch every channel.",
      "Turn on counter watch alerts and choose a folder for counter clips if wanted."
    ],
    cautions: ["Cameras must send H.264 video for the billing PC."]
  },
  {
    id: "photo_bill",
    title: "Bill from a product photo (Photo bill)",
    route: "/admin/hardware/product-photos",
    area: "Settings → Printers, Scanners & Cameras → Product photos",
    roles: ["ADMIN"],
    keywords: ["photo bill","product photos","photo to bill","teach product photo","bill by photo"],
    summary: "Teach products from phone photos so billing can suggest the product from a photo. The cashier always confirms; prices come from WineShopPOS.",
    steps: ["Open Settings → Printers, Scanners & Cameras → Product photos.", "Teach products by adding photos.", "Turn on Photo bill for this PC.", "At billing, take a photo and tap the suggested product."]
  },
  {
    id: "add_stock_manual",
    title: "How bottles get into stock (purchases only) and how to correct stock",
    route: "/purchasing/receive",
    area: "Stock In → Receive Stock / Stock → Current Stock",
    roles: ["ADMIN","MANAGER"],
    keywords: ["add stock","increase stock","opening stock","new product stock","stock shows 0","stock zero","stock adjustment","stock correction","broken bottles","damaged stock","correct stock","minimum stock","low-stock alert"],
    summary: "New bottles come in only through Stock In → Receive Stock (a supplier purchase). Creating or editing a product never changes stock, so a new product shows 0 until its purchase is received. Stock → Current Stock is for corrections: damage, broken, missing, customer/supplier return or a count correction.",
    steps: [
      "New product: after Create Product the app opens Stock In → Receive Stock with a line for that product; enter supplier, invoice, cases/bottles and cost, then receive.",
      "Existing product: open Stock In → Receive Stock (or Products → Edit → Receive purchase).",
      "Correction: open Stock → Current Stock, pick the product in Stock Adjustment, choose Damage / Broken / Missing / Stock Correction / return, enter the quantity (negative removes bottles) and a reason.",
      "To match the shelf, use Stock → Physical Count.",
      "Or ask AI Manager for a correction, for example \"3 Kingfisher broken\". AI Manager never adds bought stock."
    ],
    cautions: [
      "\"Low-stock alert at\" on the product form (formerly Minimum Stock) is only the warning level, not the stock count.",
      "Bought stock must go through Receive Stock so cost and FIFO are correct."
    ]
  },
  {
    id: "sell_billing_float",
    title: "Billing screen, Quick Add buttons and the floating bill",
    route: "/pos",
    area: "Sell → Billing",
    roles: ["ADMIN","MANAGER","CASHIER"],
    keywords: ["billing","complete sale","quick add","snack","cigarette","5 rupees","10 rupees","20 rupees","floating bill","floater","float window","not set up","camera scan","this device camera","auto print","clear bill","bill panel"],
    summary: "Sell → Billing: scan or search, pick CASH / UPI / CARD and Complete Sale. The bill panel keeps Quick Add, Amount to collect, payment buttons and Complete Sale visible while the item list scrolls. Quick Add ₹5 / ₹10 / ₹15 / ₹20 bills one real stocked product (name contains snack or cigarette) at exactly that price; it says Not set up when none matches. The Floating bill window stays on top of other apps and, after the first item, offers +₹5/10/15/20, CASH / UPI / CARD and Complete sale.",
    steps: [
      "Scan with the USB scanner (always on) or use the camera button next to the search box.",
      "Pick CASH, UPI or CARD and select Complete Sale; switch on Auto Print to print every receipt.",
      "To set up a Quick Add button, create the snack or cigarette product at that exact price and receive its stock in Stock In → Receive Stock.",
      "Select Floating bill to open the small always-on-top window; finish the sale there with Complete sale."
    ],
    cautions: ["If two products match a Quick Add price the button refuses to guess.", "Discounts or price changes that need a reason must be done in the main app, not the floating bill.", "The floating bill needs Microsoft Edge or Chrome."]
  },
  {
    id: "menu_map_2026_12",
    title: "Where pages are in the menu (new names, December 2026)",
    route: "/pos",
    area: "Main menu",
    roles: ["ADMIN","MANAGER","CASHIER"],
    keywords: ["where is","menu","find page","renamed","moved","operations","purchases & suppliers","inventory","settings & admin","reports & compliance","pos & billing","invoice ocr","invoice inbox","purchase planner","procurement","purchase intelligence","inventory intelligence","ageing & fifo","stock count","shop import","manual / ocr add","loss & exceptions","profit intelligence","invoice profit","recommendations","offline queue","phone scanner","customer & credit","access control","audit log","product cleanup","shift"],
    summary: "The menu is grouped by job. Sell: Billing, Bills (was Sales), Returns & Voids, Cashier Shift, Customer Credit, Offline Bills, Use Phone as Scanner. Products: Product Master, Add Many Products (was Manual / OCR Add), Barcode Labels, Import from Old Software (was Shop Import). Stock In (was Purchases & Suppliers): Receive Stock, Scan Invoice Photo (was Invoice OCR), Saved Invoices (was Invoice Inbox), What to Order (was Purchase Planner), Purchase Orders (was Procurement), Suppliers. Stock (was Inventory): Current Stock, Physical Count (was Stock Count), Shop-to-Shop Transfer. Reports & Insights: Reports & Downloads, Excise Register, License Details (was Liquor Compliance), Stock Health (was Inventory Intelligence), Old Stock & Ageing (was Ageing & FIFO), Supplier & Cost Trends (was Purchase Intelligence). Day & Staff (was Operations): Daily Closing, Expenses, Waiting for Approval, Staff, Payroll. Owner Center: Overview, Profit (was Profit Intelligence), Profit per Bill (was Invoice Profit), Losses & Red Flags (was Loss & Exceptions), Suggested Actions (was Recommendations), AI Manager, WhatsApp Summary, Telegram Alerts. Settings (was Settings & Admin): Shop Settings, Users, Role Permissions (was Access Control), Change History (was Audit Log), Printers, Scanners & Cameras (was Hardware), Backup & Recovery, Delete Test Products (was Product Cleanup).",
    steps: ["Use the main menu section for the job (Sell, Products, Stock In, Stock, Reports & Insights, Day & Staff, Owner Center, Settings).", "Each page shows a one-line \"what this page is for\" under the tabs.", "Old links still open the new page."],
    cautions: ["Who can open each page did not change."]
  }
];

function normalize(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9₹]+/g, " ")
    .trim();
}

function tokens(value) {
  return new Set(normalize(value).split(/\s+/).filter((t) => t.length > 1));
}

function scoreTopic(topic, question) {
  const q = normalize(question);
  const qTokens = tokens(question);
  let score = 0;

  for (const phrase of topic.keywords) {
    const p = normalize(phrase);
    if (q.includes(p)) score += p.includes(" ") ? 10 : 5;
    for (const token of tokens(phrase)) {
      if (qTokens.has(token)) score += 1;
    }
  }

  const searchable = tokens(`${topic.title} ${topic.area} ${topic.summary}`);
  for (const token of qTokens) {
    if (searchable.has(token)) score += 1;
  }
  return score;
}

export function searchAppKnowledge(question) {
  const cleaned = String(question || "").trim().slice(0, 500);
  if (!cleaned) throw new Error("A functionality help question is required.");

  const ranked = TOPICS
    .map((topic) => ({ topic, score: scoreTopic(topic, cleaned) }))
    .sort((a,b) => b.score - a.score || a.topic.title.localeCompare(b.topic.title));

  const positive = ranked.filter((x) => x.score > 0).slice(0, 4);
  const selected = positive.length ? positive : [];

  return {
    question: cleaned,
    knowledge_version: "2026-12-28-v39-counter-mic-screen-dev",
    read_only: true,
    manual_reference: USER_MANUAL_REFERENCE,
    found: selected.length > 0,
    matches: selected.map(({topic,score}) => ({
      id: topic.id,
      title: topic.title,
      area: topic.area,
      route: topic.route,
      roles: topic.roles,
      summary: topic.summary,
      steps: topic.steps,
      cautions: topic.cautions || [],
      relevance_score: score
    })),
    fallback: selected.length ? null :
      "This workflow is not in the verified WineShopPOS functionality knowledge set. Do not invent steps; tell the user you do not have verified app guidance for it."
  };
}

export const APP_KNOWLEDGE_TOPICS = TOPICS;
