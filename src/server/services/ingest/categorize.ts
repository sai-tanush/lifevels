export type CategorizeMatch = "contains" | "starts_with";

export type CategorizeRule = {
  pattern: string;
  match: CategorizeMatch;
  categoryId: string;
  priority?: number;
  wordBoundary?: boolean;
};

export type CategoryLike = {
  id: string;
  name: string;
  type: "income" | "expense";
};

export type UserRuleLike = {
  pattern: string;
  match: CategorizeMatch;
  categoryId: string;
  priority?: number;
};

type BuiltInGroup = {
  category: string;
  type: "income" | "expense";
  keywords: string[];
};

export const BUILT_IN_RULES: BuiltInGroup[] = [
  {
    category: "Food",
    type: "expense",
    keywords: [
      "swiggy",
      "zomato",
      "dominos",
      "restaurant",
      "cafe",
      "coffee",
      "starbucks",
      "bakery",
      "eatsure",
      "dining",
      "food",
    ],
  },
  {
    category: "Transport",
    type: "expense",
    keywords: [
      "uber",
      "ola",
      "rapido",
      "metro",
      "irctc",
      "petrol",
      "fuel",
      "fastag",
      "parking",
      "toll",
    ],
  },
  {
    category: "Shopping",
    type: "expense",
    keywords: ["amazon", "flipkart", "myntra", "ajio", "meesho", "nykaa", "shopping", "mall"],
  },
  {
    category: "Groceries",
    type: "expense",
    keywords: [
      "bigbasket",
      "blinkit",
      "zepto",
      "dmart",
      "instamart",
      "grocery",
      "groceries",
      "supermarket",
      "vegetables",
      "milk",
    ],
  },
  {
    category: "Subscriptions",
    type: "expense",
    keywords: [
      "netflix",
      "spotify",
      "hotstar",
      "prime",
      "youtube",
      "subscription",
      "icloud",
      "google one",
    ],
  },
  {
    category: "Bills & Utilities",
    type: "expense",
    keywords: [
      "airtel",
      "jio",
      "electricity",
      "bescom",
      "tata power",
      "gas",
      "broadband",
      "wifi",
      "water",
      "recharge",
      "dth",
      "postpaid",
      "bill",
    ],
  },
  {
    category: "Rent",
    type: "expense",
    keywords: ["rent", "landlord"],
  },
  {
    category: "Health",
    type: "expense",
    keywords: [
      "pharmacy",
      "hospital",
      "clinic",
      "doctor",
      "medical",
      "medicine",
      "apollo",
      "1mg",
      "gym",
      "diagnostic",
    ],
  },
  {
    category: "Education",
    type: "expense",
    keywords: ["course", "udemy", "coursera", "tuition", "school", "college", "exam"],
  },
  {
    category: "Travel",
    type: "expense",
    keywords: ["flight", "airline", "indigo", "hotel", "travel", "makemytrip", "goibibo"],
  },
  {
    category: "Entertainment",
    type: "expense",
    keywords: ["movie", "cinema", "bookmyshow", "concert", "gaming"],
  },
  {
    category: "Investments/SIP",
    type: "expense",
    keywords: [
      "sip",
      "mutual fund",
      "zerodha",
      "groww",
      "upstox",
      "nps",
      "ppf",
      "demat",
      "etf",
      "invest",
    ],
  },
  {
    category: "Gifts",
    type: "expense",
    keywords: ["gift", "donation", "charity"],
  },
  {
    category: "Salary",
    type: "income",
    keywords: ["salary", "sal", "payroll", "stipend"],
  },
  {
    category: "Freelance",
    type: "income",
    keywords: ["freelance", "upwork", "fiverr", "client"],
  },
  {
    category: "Interest",
    type: "income",
    keywords: ["interest", "int credit", "dividend"],
  },
];

const BUILT_IN_PRIORITY = 10_000;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function buildBuiltInRules(categories: CategoryLike[]): CategorizeRule[] {
  const byKey = new Map<string, string>();
  for (const category of categories) {
    byKey.set(`${category.type}:${category.name.trim().toLowerCase()}`, category.id);
  }
  const rules: CategorizeRule[] = [];
  let order = 0;
  for (const group of BUILT_IN_RULES) {
    const categoryId = byKey.get(`${group.type}:${group.category.toLowerCase()}`);
    if (!categoryId) continue;
    for (const keyword of group.keywords) {
      rules.push({
        pattern: keyword,
        match: "contains",
        categoryId,
        priority: BUILT_IN_PRIORITY + order,
        wordBoundary: true,
      });
      order += 1;
    }
  }
  return rules;
}

export function buildCategorizeRules(
  categories: CategoryLike[],
  userRules: UserRuleLike[],
): CategorizeRule[] {
  const user = userRules
    .filter((rule) => rule.pattern.trim().length > 0)
    .map((rule) => ({
      pattern: rule.pattern,
      match: rule.match,
      categoryId: rule.categoryId,
      priority: rule.priority ?? 100,
      wordBoundary: false,
    }));
  return [...user, ...buildBuiltInRules(categories)];
}

export function categorize(narration: string, rules: CategorizeRule[]): string | null {
  const text = narration.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
  if (!text) return null;
  const sorted = [...rules].sort(
    (a, b) => (a.priority ?? 100) - (b.priority ?? 100),
  );
  for (const rule of sorted) {
    const pattern = rule.pattern.replace(/\s+/g, " ").trim().toLowerCase();
    if (!pattern) continue;
    const matched =
      rule.match === "starts_with"
        ? text.startsWith(pattern)
        : rule.wordBoundary
          ? new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(pattern)}(?:$|[^a-z0-9])`).test(text)
          : text.includes(pattern);
    if (matched) return rule.categoryId;
  }
  return null;
}

export function categorizeNarration(
  narration: string,
  categories: CategoryLike[],
  userRules: UserRuleLike[],
): string | null {
  return categorize(narration, buildCategorizeRules(categories, userRules));
}
