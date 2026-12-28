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
      ["Not everyone had dessert.", "Include only the people who shared each expense. Split equally, by exact amount, or by percentage."],
      ["One bill. A different payer.", "Record who paid separately from who shares the cost. Add temporary members now and invite them later."],
      ["End the night, not the friendship.", "Check clear balances and suggested reimbursements. Pay each other outside the app, then record the repayment."],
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
      ["Different currencies. One clear picture.", "Keep each expense in its original currency and review balances in your group’s display currency. New exchange rates need internet."],
      ["Off the grid? Keep going.", "After signing in and preparing the app online, edit expenses offline. Changes sync when you reconnect; conflicts are yours to resolve."],
      ["See where the trip took your budget.", "Explore reports by payer, split share, category, and tag. Filter the charts to focus on meals, transport, or a particular day’s tags."],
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
      ["Fair doesn’t always mean fifty-fifty.", "Use percentages or exact amounts when rent or groceries should be shared differently. Choose participants for every expense."],
      ["A place for all the little things.", "Organize expenses with categories, tags, and emojis. Import existing transactions with CSV column mapping and a preview."],
      ["A clearer picture at the end of the month.", "Review the group history and interactive reports, check who owes what, and record reimbursements when you have paid."],
    ],
    help: "organizing",
  },
] as const;

export const competitors = [
  {
    slug: "splitwise",
    name: "Splitwise",
    intro: "A familiar choice with web and native mobile apps, plus an optional Pro plan. Open Expense Splitter is an alternative for people who want free hosted features today and a self-hosting option.",
    sources: ["https://www.splitwise.com/", "https://www.splitwise.com/pro"],
    values: ["Available", "Available", "Check current plan", "Check current plan", "Check current plan", "iOS, Android & web", "Free + Pro", "Not verified"],
  },
  {
    slug: "settle-up",
    name: "Settle Up",
    intro: "Built for travellers, flatmates, and couples, with shared group expenses and minimized repayments. Compare what is confirmed by its official site, rather than assuming a missing feature.",
    sources: ["https://settleup.io/", "https://apps.apple.com/app/settle-up-group-expenses/id737534985"],
    values: ["Available", "Available", "Check current plan", "Check current plan", "Check current plan", "iOS, Android & web", "Check current plan", "Not verified"],
  },
  {
    slug: "tricount",
    name: "Tricount",
    intro: "Tricount also offers free expense tracking with no ads or daily expense cap, including custom splits, currencies, offline tracking, and insights. The differences are about fit and control—not pretending it isn’t free.",
    sources: ["https://tricount.com/", "https://tricount.com/features"],
    values: ["Available", "Available", "Available", "Available", "Available", "iOS & Android", "Free expense tracking", "Not verified"],
  },
] as const;

export const comparisonRows = [
  ["Shared group expenses", "Included"],
  ["Balances & repayment suggestions", "Included"],
  ["Unequal splits", "Amounts & percentages"],
  ["Multi-currency expenses", "Included"],
  ["Offline expense editing", "After online setup"],
  ["Devices", "Web & installable PWA"],
  ["Hosted pricing", "Free today"],
  ["Self-hosting", "Free; CC BY-NC 4.0"],
] as const;
