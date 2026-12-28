export const APP = "https://app.openexpensesplitter.com";
export const DOCS = "https://docs.openexpensesplitter.com";
export const SOURCE = "https://github.com/loic294/open-expense-splitter";
export const DONATE = "https://buymeacoffee.com/loicba";

export const scenarios = [
  {
    slug: "dinner-with-friends",
    label: "Dinner with friends",
    searchTitle: "Dinner Bill Splitter for Friends",
    icon: "🍽️",
    color: "bg-accent",
    eyebrow: "MORE GOOD FOOD. LESS MENTAL MATH.",
    title: "You get the next round. We’ll keep track.",
    description: "Dinner, drinks, and the ride home. Keep every shared cost together, even when a different friend picks up each bill.",
    example: "Friday dinner",
    amount: "$90",
    points: [
      ["Not everyone had dessert.", "Leave Alex out of the wine and split dessert only between the people who ordered it. Use equal shares, exact amounts, or percentages for each expense.", "help/splitting"],
      ["One bill. A different payer.", "Record who picked up the dinner bill separately from who shares it. Add a temporary member for a friend who has not joined the app yet.", "help/groups"],
      ["Let your assistant read the receipt.", "Give a receipt photo to a compatible AI assistant, review the extracted items, and authorize saving the expense through MCP. Receipt reading is done by the assistant, not a built-in app scanner.", "development/mcp-clients"],
      ["End the night, not the friendship.", "Check clear balances and suggested reimbursements for dinner, drinks, and the taxi. Pay each other outside the app, then record the repayment.", "help/balances"],
    ],
    help: "splitting",
  },
  {
    slug: "travel",
    label: "Trips & adventures",
    searchTitle: "Trip Expense Splitter & Multiple Currencies",
    icon: "✳",
    color: "bg-success",
    eyebrow: "COLLECT MEMORIES. NOT IOUS.",
    title: "Big adventures. Little accounting.",
    description: "Flights, a place to stay, and that tiny café you found. One shared group for the whole trip, wherever it takes you.",
    example: "Weekend in Lisbon",
    amount: "€240",
    points: [
      ["Offline when the road goes quiet.", "Sign in and wait for Ready for offline use before leaving. Add or edit expenses on the train or in airplane mode, then sync on reconnect. New groups, invitations, CSV imports, and uncached exchange rates need internet.", "help/offline"],
      ["The mobile app, without the app store.", "Install the responsive PWA on your phone and keep your trip one tap away. Use the same group from a desktop browser when it is time to review the bigger picture.", "help/offline"],
      ["Bring the trip’s CSV expenses along.", "Import a bank or card CSV while online. Map the date, amount, and description, choose the payer and participants, and review the preview before adding the travel expenses.", "help/csv-import"],
      ["Different currencies. One clear picture.", "Keep the original euros for the hotel and dollars for the flights. Review balances in the group’s display currency and filter reports by category, payer, or trip tags. Fetch new exchange rates while online.", "help/currencies"],
    ],
    help: "currencies",
  },
  {
    slug: "households",
    label: "Homes & roommates",
    searchTitle: "Roommate & Household Expense Splitter",
    icon: "⌂",
    color: "bg-info",
    eyebrow: "SHARE A HOME. NOT A SPREADSHEET.",
    title: "A happy home starts with a fair share.",
    description: "Rent, groceries, utilities, and the occasional emergency coffee run. Make the everyday costs of living together easier to follow.",
    example: "Our happy little home",
    amount: "$180",
    points: [
      ["Your bank CSV. Your shared household.", "Bring in a statement instead of typing every grocery and utility bill. Map columns, set the default payer and participants, and preview the import. Save a mapping preset for the next statement.", "help/csv-import"],
      ["Rent is 60/40. Groceries are not.", "Use percentages for unequal rent, exact amounts for specific purchases, or equal shares for shared groceries. Leave a roommate out of a purchase they did not share.", "help/splitting"],
      ["A place for all the little things.", "Tag expenses by month and organize them into rent, utilities, groceries, and household purchases. Use bulk edits and configurable columns to keep the shared list readable.", "help/organizing"],
      ["A clearer picture at month-end.", "Use interactive reports to see spending by payer, split share, category, and tag. Check the suggested reimbursements and record them after paying outside the app. Scheduled recurring bills are not automated.", "help/reports"],
    ],
    help: "organizing",
  },
] as const;

export const comparisonRows = [
  ["groups", "Shared groups & repayment suggestions"],
  ["splits", "Unequal expense splits"],
  ["currencies", "Currency conversion"],
  ["offline", "Offline expense editing"],
  ["web", "Desktop web app"],
  ["mobile", "Mobile app"],
  ["csv", "General CSV import & column mapping"],
  ["receipts", "Read a receipt into an expense"],
  ["attachments", "Store receipt photos in the app"],
  ["mcp", "Official MCP assistant access"],
  ["recurring", "Automatic recurring expenses"],
  ["reports", "Spending charts & reports"],
  ["unlimited", "Unlimited daily expense entry"],
  ["ads", "Ad-free expense tracking"],
  ["payments", "Payment integrations & requests"],
  ["selfHosting", "Self-hosting"],
] as const;

type ComparisonKey = typeof comparisonRows[number][0];
export type ComparisonCell = {
  status: "included" | "paid" | "unavailable" | "assisted";
  text: string;
};
type ComparisonFeatures = Record<ComparisonKey, ComparisonCell>;

export const ourFeatures: ComparisonFeatures = {
  groups: { status: "included", text: "Groups, balances & suggested repayments" },
  splits: { status: "included", text: "Equal, exact amounts & percentages" },
  currencies: { status: "included", text: "Original currencies & group display currency" },
  offline: { status: "included", text: "After online setup; sync on reconnect" },
  web: { status: "included", text: "Responsive browser app" },
  mobile: { status: "included", text: "Installable PWA; not a native app" },
  csv: { status: "included", text: "Column mapping, preview & saved presets" },
  receipts: { status: "assisted", text: "Via a compatible AI assistant + MCP; review before saving" },
  attachments: { status: "unavailable", text: "No built-in receipt attachment storage" },
  mcp: { status: "included", text: "Authorized read/write access; assistant setup required" },
  recurring: { status: "unavailable", text: "Add recurring bills manually" },
  reports: { status: "included", text: "By payer, split share, category & tag" },
  unlimited: { status: "included", text: "No daily entry cap" },
  ads: { status: "included", text: "No advertising" },
  payments: { status: "unavailable", text: "Pay elsewhere, then record the repayment" },
  selfHosting: { status: "included", text: "Only self-hostable app in this comparison; CC BY-NC 4.0" },
};

interface Competitor {
  slug: string;
  name: string;
  intro: string;
  price: string;
  priceNote: string;
  sources: { label: string; url: string }[];
  features: ComparisonFeatures;
}

export const competitors: Competitor[] = [
  {
    slug: "splitwise",
    name: "Splitwise",
    intro: "A familiar choice with web and native mobile apps, plus an optional Pro plan. Open Expense Splitter is an alternative for people who want free hosted features today and a self-hosting option.",
    price: "Free + Pro",
    priceNote: "U.S. App Store Pro purchases: US$2.99, $3.99, $4.99, $29.99 and $39.99. The public listing does not identify each option’s billing period. Monthly and annual plans exist; your checkout shows the applicable price and term.",
    sources: [
      { label: "Pro features & plan types", url: "https://kb.splitwise.com/pro/what-is-splitwise-pro" },
      { label: "U.S. iOS features & listed prices", url: "https://apps.apple.com/us/app/splitwise/id458023433" },
      { label: "Pro subscription", url: "https://www.splitwise.com/pro" },
    ],
    features: {
      groups: { status: "included", text: "Groups & simplified debts" },
      splits: { status: "included", text: "Percentages, shares & exact amounts" },
      currencies: { status: "paid", text: "Pro converts balances; free tracks separate currencies" },
      offline: { status: "included", text: "Offline expense entry" },
      web: { status: "included", text: "Web app" },
      mobile: { status: "included", text: "Native iOS & Android apps" },
      csv: { status: "unavailable", text: "No general CSV mapper in the listed features; CSV export is supported. Pro bank import is a separate feature." },
      receipts: { status: "paid", text: "Pro: built-in OCR scanning & itemization" },
      attachments: { status: "included", text: "Receipt attachments; Pro upgrades high-resolution storage" },
      mcp: { status: "unavailable", text: "No first-party MCP connector listed" },
      recurring: { status: "included", text: "Weekly, monthly & other recurring bills" },
      reports: { status: "paid", text: "Pro: spending charts & category budgets" },
      unlimited: { status: "paid", text: "Pro: unlimited; free is 4 expenses per day" },
      ads: { status: "paid", text: "Pro removes advertising" },
      payments: { status: "included", text: "Payment integrations; availability varies by region" },
      selfHosting: { status: "unavailable", text: "Hosted service; no self-hosting option" },
    },
  },
  {
    slug: "settle-up",
    name: "Settle Up",
    intro: "Built for travellers, flatmates, and couples, with shared group expenses and minimized repayments. Compare what is confirmed by its official site, rather than assuming a missing feature.",
    price: "Free · Premium US$3.99/month or $19.99/year",
    priceNote: "U.S. iOS prices. Group Premium: US$5.99/week, $9.99/2 weeks, $14.99/month, $29.99/2 months, $39.99/year, or $149.99 lifetime. Group plans cover a group, not every group in an account.",
    sources: [
      { label: "Official product site", url: "https://settleup.io/" },
      { label: "Features, recurring bills & Splitwise import", url: "https://settleup.io/tips" },
      { label: "U.S. iOS Premium features & prices", url: "https://apps.apple.com/us/app/settle-up-group-expenses/id737534985" },
      { label: "Bitcoin Lightning payments", url: "https://settleup.io/lightning" },
    ],
    features: {
      groups: { status: "included", text: "Shared groups & minimized transfers" },
      splits: { status: "included", text: "Unequal shares & multiple payers" },
      currencies: { status: "included", text: "Automatic or custom exchange rates" },
      offline: { status: "included", text: "Offline editing & later sync" },
      web: { status: "included", text: "Web app & shared group links" },
      mobile: { status: "included", text: "Native iOS & Android apps" },
      csv: { status: "unavailable", text: "No general CSV mapper; Splitwise import brings members & balances, not expense history" },
      receipts: { status: "unavailable", text: "Receipt photos, not OCR scanning, are listed" },
      attachments: { status: "paid", text: "Premium: attach receipt photos" },
      mcp: { status: "unavailable", text: "No MCP connector listed; voice-assistant integrations are documented separately" },
      recurring: { status: "paid", text: "Premium: recurring & future expenses" },
      reports: { status: "paid", text: "Premium: statistics by category & member" },
      unlimited: { status: "included", text: "No daily entry cap listed" },
      ads: { status: "paid", text: "Premium removes advertising" },
      payments: { status: "included", text: "Optional Bitcoin Lightning payments via an external wallet; network fees apply" },
      selfHosting: { status: "unavailable", text: "Hosted service; no self-hosting option" },
    },
  },
  {
    slug: "tricount",
    name: "Tricount",
    intro: "Tricount also offers free expense tracking with no ads or daily expense cap, including custom splits, currencies, offline tracking, and insights. The differences are about fit and control—not pretending it isn’t free.",
    price: "Free expense tracking · no paid tracking plan",
    priceNote: "Premium has been discontinued. Optional bunq card and travel services are separate; prices and availability vary by service and region.",
    sources: [
      { label: "Current features", url: "https://tricount.com/features" },
      { label: "Premium retirement & export limitations", url: "https://help.tricount.com/articles/tricount-faqs" },
      { label: "Splitwise importer", url: "https://tricount.com/features/splitwise-importer" },
      { label: "Recurring-bill comparison", url: "https://tricount.com/comparisons/tricount-vs-splitwise" },
      { label: "Payment requests", url: "https://tricount.com/features/payment-requests" },
    ],
    features: {
      groups: { status: "included", text: "Shared expenses & suggested repayments" },
      splits: { status: "included", text: "Custom amounts & unequal shares" },
      currencies: { status: "included", text: "Different currencies in one trip" },
      offline: { status: "included", text: "Offline entry & later sync" },
      web: { status: "unavailable", text: "Current product lists iOS & Android apps" },
      mobile: { status: "included", text: "Native iOS & Android apps" },
      csv: { status: "unavailable", text: "Splitwise importer, not a general CSV mapper; CSV export requires contacting support" },
      receipts: { status: "unavailable", text: "Receipt photos, not OCR scanning, are listed" },
      attachments: { status: "included", text: "Attach receipt photos" },
      mcp: { status: "unavailable", text: "No first-party MCP connector listed" },
      recurring: { status: "unavailable", text: "Add each recurring bill manually" },
      reports: { status: "included", text: "Spending insights" },
      unlimited: { status: "included", text: "No daily expense cap" },
      ads: { status: "included", text: "No ads" },
      payments: { status: "included", text: "Payment requests; region and payment-method restrictions apply" },
      selfHosting: { status: "unavailable", text: "Hosted service; no self-hosting option" },
    },
  },
];
