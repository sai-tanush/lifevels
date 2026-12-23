import { CATEGORY_HINTS } from "./playbook";
import {
  amountsMentionedInText,
  hasAmbiguousMoneyAmount,
  textMentionsAmount,
} from "./normalize";

export { amountsMentionedInText, hasAmbiguousMoneyAmount, textMentionsAmount };

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function mentionsWord(text: string, word: string): boolean {
  return new RegExp(`\\b${escapeRegex(word)}\\b`, "i").test(text);
}

/** True when the user's message supports the chosen category name or a clear hint word. */
export function categoryEvidencedInText(text: string, categoryName: string): boolean {
  const category = categoryName.trim().toLowerCase();
  if (!category) return false;
  const lower = text.toLowerCase();
  if (category.includes("&") || category.includes("/")) {
    if (lower.includes(category)) return true;
  } else if (mentionsWord(lower, category)) {
    return true;
  }
  for (const [word, mapped] of Object.entries(CATEGORY_HINTS)) {
    if (mapped.toLowerCase() === category && mentionsWord(lower, word)) return true;
  }
  return false;
}

const MERCHANT_WORDS =
  "bigbasket|blinkit|zepto|instamart|dmart|jiomart|amazon|flipkart|myntra|ajio|nykaa|irctc|bookmyshow|makemytrip|goibibo|ixigo|redbus|croma|ikea|decathlon|tanishq|lenskart|spencers|licious|freshtohome|milkbasket|countrydelight|reliance|tatacliq|vijaysales|ratnadeep|succor|dunzo|porter|paytm|phonepe|gpay|cred|practo|1mg|netmeds|apollo|pharmeasy|zerodha|groww|upstox|policybazaar";

const EXPENSE_ACTION_DIRECTION_LATIN =
  /\b(?:spent|spend|spending|paid|pay|repaid|bought|buy|buying|purchase[ds]?|ordered|ordering|recharged?|gave|give|sent|send|transferred\s+(?:out|to)|debited|deducted|charged|cost|kharch\w*|liya|liye|li|diya|diye|di|bhara|bharna|chukaya|chukana|kharida|kharide|khareeda|khareede|ate|drank|expense|expenses|paid\s+back|booked|treated|tipped|donated|subscribed|topped\s+up|filled)\b/iu;

const EXPENSE_NOUN_DIRECTION_LATIN = new RegExp(
  `\\b(?:bill|bills|rent|emi|fee|fees|subscription|subscriptions?|order|electricity|electric|power|water|gas|lpg|cylinder|wifi|broadband|internet|recharge|recharges|dth|cable|maintenance|society|mobile|netflix|prime|hotstar|disney|spotify|youtube|ott|membership|medicine|medicines|doctor|clinic|hospital|dentist|gym|yoga|fitness|health|spectacles|lens|glasses|haircut|salon|spa|education|school|college|tuition|course|class|classes|book|books|notebook|stationery|exam|travel|flight|flights|train|hotel|stay|resort|trip|holiday|vacation|visa|passport|airport|movie|movies|cinema|film|show|concert|game|gaming|bowling|park|museum|event|match|sports|party|sip|mf|investment|investments|stocks|shares|trading|fd|rd|ppf|nps|elss|crypto|gift|gifts|present|birthday|anniversary|wedding|donation|charity|puja|pooja|festival|diwali|holi|rakhi|flowers|bouquet|toy|toys|shopping|clothes|clothing|shirt|tshirt|jeans|trousers|saree|dress|kurta|shoes|chappal|sandal|watch|laptop|phone|electronics|headphones|earbuds|charger|jewellery|gold|cosmetics|perfume|groceries|grocery|kirana|vegetables|vegetable|sabzi|sabji|fruits|fruit|milk|curd|paneer|bread|atta|flour|rice|dal|pulses|oil|ghee|sugar|salt|masala|spices|spice|ration|provision|supermarket|snacks|snack|tea|chai|coffee|cafe|restaurant|swiggy|zomato|biryani|dosa|idli|pizza|burger|sandwich|noodles|meal|tiffin|khana|nashta|sweets|mithai|cake|icecream|juice|shake|vada|pav|samosa|poha|upma|paratha|roti|curry|chicken|mutton|fish|egg|eggs|omelette|thali|buffet|canteen|foodcourt|bakery|patisserie|chocolate|candy|biscuit|packet|drink|soda|lassi|milkshake|auto|ola|uber|rapido|cab|taxi|metro|bus|petrol|diesel|cng|fuel|parking|toll|fastag|tyres|tyre|puncture|carwash|servicing|service|repair|bike|car|dinner|lunch|breakfast|brunch|split|food|${MERCHANT_WORDS})\\b`,
  "iu",
);

const INCOME_DIRECTION_LATIN =
  /\b(?:received|receive|receiving|credited|credit(?!\s*card)|salary|stipend|wages|refund(?:ed)?|cashback|earned|earn|earnings|income|mila|mile|mili|aaya|aayi|aaye|interest|dividend|bonus|incentive|reimbursed|reimbursement|returned|sold|profit|freelance|invoice)\b|\b(?:got|get)\s+(?:paid|\d+|rs\b|rupees\b|inr\b|₹|salary|money|payment|refund|cashback|bonus|interest|reimbursement)\b|\bpaid\s+me(?:\s+back)?\b|\btransferred\s+in\b/iu;

const INCOME_DIRECTION_DEVANAGARI =
  /मिला|मिले|मिली|आया|आई|आय|वेतन|तनख्वाह|सैलरी|कमाया|कमाई|बोनस|ब्याज|रिफंड|कैशबैक|वापस\s+मिला|प्राप्त/u;

const EXPENSE_ACTION_DEVANAGARI =
  /खर्च|खर्चा|खरीदा|खरीदे|खरीद|दिया|दिए|लिया|भरा|भरी|भराई|चुकाया|चुकाना|खाया|पिया|भुगतान/u;

const EXPENSE_NOUN_DEVANAGARI =
  /बिल|किराया|खाना|दवा|ऑटो|कैब|किराना|दुकान|सामान|रिचार्ज|एफटी/u;

const TWO_WAY_DIRECTION_RE = /\b(?:transfer|transferred|settle[ds]?|settlement|adjust(?:ed|ment)?)\b|उधार|हिसाब\s+बराबर/iu;

export type MoneyDirection = "expense" | "income" | "unclear";

export type MoneyDirectionCues = { expense: boolean; income: boolean; twoWay?: boolean };

function splitDirectionClauses(text: string): string[] {
  return text
    .split(/(?:\s+(?:and|aur|also|then|phir|but|lekin)\s+)|[,;.](?=\s|$)/i)
    .map((clause) => clause.trim())
    .filter(Boolean);
}

/** Expense/income cue detection with known phrase exceptions ("got paid", "got debited"). */
export function detectMoneyDirectionCues(text: string): MoneyDirectionCues {
  let cleaned = ` ${text.toLowerCase()} `;
  let expense = false;
  let income = false;
  const replaceAll = (pattern: RegExp) => {
    cleaned = cleaned.replace(pattern, " ");
  };
  if (/\bgot\s+(?:debited|charged|deducted|cut)\b/i.test(cleaned)) {
    expense = true;
    replaceAll(/\bgot\s+(?:debited|charged|deducted|cut)\b/gi);
  }
  if (/\b(?:got|get)\s+paid\b/i.test(cleaned)) {
    income = true;
    replaceAll(/\b(?:got|get)\s+paid\b/gi);
  }
  if (/\bpaid\s+me(?:\s+back)?\b/i.test(cleaned)) {
    income = true;
    replaceAll(/\bpaid\s+me(?:\s+back)?\b/gi);
  }
  if (/\b(?:on|from|for)\s+(?:my\s+)?orders?\b/i.test(cleaned)) {
    replaceAll(/\b(?:on|from|for)\s+(?:my\s+)?orders?\b/gi);
  }
  if (/\btransfer(?:red)?\s+(?:out|from)\b/i.test(cleaned)) {
    expense = true;
    replaceAll(/\btransfer(?:red)?\s+(?:out|from)\b/gi);
  }
  if (/\btransfer(?:red)?\s+in\b/i.test(cleaned)) {
    income = true;
    replaceAll(/\btransfer(?:red)?\s+in\b/gi);
  }
  const twoWay = TWO_WAY_DIRECTION_RE.test(cleaned);
  replaceAll(/\bcredit\s+card\b/gi);
  replaceAll(/\bdebit\s+card\b/gi);
  const actionExpense = EXPENSE_ACTION_DIRECTION_LATIN.test(cleaned) || EXPENSE_ACTION_DEVANAGARI.test(text);
  const nounExpense =
    EXPENSE_NOUN_DIRECTION_LATIN.test(cleaned) || EXPENSE_NOUN_DEVANAGARI.test(text);
  const latinIncome = INCOME_DIRECTION_LATIN.test(cleaned) || INCOME_DIRECTION_DEVANAGARI.test(text);
  let hasExpense = expense || actionExpense || nounExpense;
  const hasIncome = income || latinIncome;
  // A strong income cue plus only expense nouns in the same clause (e.g.
  // "cashback on my order") is income; a separate expense clause or an
  // expense action verb (paid/spent/bought) keeps it two-way.
  if (hasExpense && hasIncome && !expense && !actionExpense) {
    const otherExpenseClause = splitDirectionClauses(cleaned).some((clause) => {
      const clauseIncome = INCOME_INTENT_RE.test(clause) || INCOME_DIRECTION_DEVANAGARI.test(clause);
      const clauseExpense =
        EXPENSE_ACTION_DIRECTION_LATIN.test(clause) ||
        EXPENSE_NOUN_DIRECTION_LATIN.test(clause) ||
        EXPENSE_ACTION_DEVANAGARI.test(clause) ||
        EXPENSE_NOUN_DEVANAGARI.test(clause);
      return clauseExpense && !clauseIncome;
    });
    if (!otherExpenseClause) hasExpense = false;
  }
  return {
    expense: hasExpense,
    income: hasIncome,
    ...(twoWay ? { twoWay: true } : {}),
  };
}

/** Classifies one phrase: with no income/expense/two-way cues the default is expense. */
export function classifyMoneyDirection(text: string): MoneyDirection {
  const cues = detectMoneyDirectionCues(text);
  if (cues.twoWay || (cues.expense && cues.income)) return "unclear";
  if (cues.income) return "income";
  return "expense";
}

/** Clause-scopes direction cues to the chosen tool so multi-intent messages work. */
export function moneyDirectionCuesForTool(
  toolName: string,
  text: string,
): MoneyDirectionCues {
  const clauses = splitDirectionClauses(text);
  const matching = clauses.filter((clause) => {
    const cues = detectMoneyDirectionCues(clause);
    return toolName === "add_income" ? cues.income : cues.expense;
  });
  if (matching.length > 0) return detectMoneyDirectionCues(matching.join(" "));
  return detectMoneyDirectionCues(text);
}

const EXPENSE_INTENT_RE =
  /\b(spent|paid|bought|purchased|kharch\w*|debited|charged|cost|gave|recharge[ds]?|booked|ordered|order|ordering|ate|drank|liya|liye|li|diya|diye|di|bhara|chukaya|kharida|kharide|khareeda|khareede|traveled|travelled|expense|expenses|split|dinner|lunch|chai|bill|bills|rent|emi|fee|fees|subscription|bigbasket|swiggy|zomato|blinkit|zepto|amazon|flipkart|myntra|ola|uber|rapido|irctc|bookmyshow)\b/i;
const INCOME_INTENT_RE =
  /\b(received|receive|salary|credited|credit(?:ed)?|earned|income|refund|cashback|mile|mila|aaya|aya|bonus|interest|freelance|dividend|stipend|wages)\b|\bgot\s+(?:paid|\d+|rs\b|rupees\b|inr\b|₹|salary|money|payment|refund|cashback|bonus|interest)\b/i;

const OTHER_INTENT_RE =
  /\b(task|todo|journal|diary|win|habit|workout|exercise|meditation|reading|complete|reschedule|remind|add|create|mark|finish|postpone|delay|sets?|reps?|kg|bench)\b|टास्क|टूडू|जर्नल|कसरत|व्यायाम/u;

/**
 * Narrows a multi-intent message to the clauses that belong to a money tool,
 * keeping filler fragments around the cue ("paid, uh, 1,250 for electricity")
 * but stopping at another intent (task/journal/workout/opposite money cue).
 */
export function moneyIntentText(toolName: string, text: string): string {
  const clauses = splitDirectionClauses(text);
  const cue = toolName === "add_income" ? INCOME_INTENT_RE : EXPENSE_INTENT_RE;
  const otherMoneyCue = toolName === "add_income" ? EXPENSE_INTENT_RE : INCOME_INTENT_RE;
  const first = clauses.findIndex((clause) => cue.test(clause));
  if (first === -1) return text;
  const selected = [clauses[first]];
  for (let index = first + 1; index < clauses.length; index += 1) {
    const clause = clauses[index];
    if (OTHER_INTENT_RE.test(clause) || otherMoneyCue.test(clause)) break;
    selected.push(clause);
  }
  for (let index = first - 1; index >= 0; index -= 1) {
    const clause = clauses[index];
    if (OTHER_INTENT_RE.test(clause) || cue.test(clause) || otherMoneyCue.test(clause)) break;
    selected.unshift(clause);
  }
  return selected.join(" ");
}

export type RecentExpenseHint = { description: string; category: string };

export type CategoryChoice = {
  category: string | null;
  assumed: boolean;
};

const CATEGORY_STOPWORDS = new Set([
  "and",
  "are",
  "ate",
  "aaj",
  "aur",
  "the",
  "this",
  "that",
  "for",
  "from",
  "with",
  "paid",
  "spent",
  "gave",
  "got",
  "have",
  "has",
  "was",
  "were",
  "today",
  "yesterday",
  "tomorrow",
  "rupees",
  "rupee",
  "rs",
  "inr",
]);

function tokenSet(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((token) => token.length >= 3 && !CATEGORY_STOPWORDS.has(token)),
  );
}

/**
 * Picks the category for a chat expense/income when the user's words do not
 * make it certain: (1) hint map, (2) most similar recent description,
 * (3) the model's suggestion if it exists in the user's categories, (4) Other.
 * An explicit hint/name is not an assumption; fallbacks are marked assumed.
 */
export function chooseCategoryForText(
  text: string,
  availableCategories: readonly string[],
  recent: readonly RecentExpenseHint[],
  modelCategory?: string,
): CategoryChoice {
  const available = new Map<string, string>();
  for (const name of availableCategories) {
    const key = name.trim().toLowerCase();
    if (key) available.set(key, name);
  }
  if (available.size === 0) {
    const fallback = (modelCategory ?? "").trim() || null;
    return { category: fallback, assumed: false };
  }

  const lower = text.toLowerCase();
  const hits: Array<{ word: string; category: string }> = [];
  for (const [word, mapped] of Object.entries(CATEGORY_HINTS)) {
    const category = available.get(mapped.toLowerCase());
    if (category && mentionsWord(lower, word)) hits.push({ word, category });
  }
  for (const name of available.values()) {
    const lowerName = name.toLowerCase();
    const mentioned =
      lowerName.includes("&") || lowerName.includes("/")
        ? lower.includes(lowerName)
        : mentionsWord(lower, lowerName);
    if (mentioned) hits.push({ word: name, category: name });
  }
  if (hits.length > 0) {
    hits.sort((a, b) => b.word.length - a.word.length || a.word.localeCompare(b.word));
    return { category: hits[0].category, assumed: false };
  }

  const textTokens = tokenSet(text);
  let best: { score: number; category: string } | null = null;
  for (const entry of recent) {
    const category = available.get(entry.category.trim().toLowerCase());
    if (!category || !entry.description.trim()) continue;
    const descTokens = tokenSet(entry.description);
    let score = 0;
    for (const token of descTokens) {
      if (textTokens.has(token)) score += 2;
      else if ([...textTokens].some((word) => word.startsWith(token) || token.startsWith(word))) {
        score += 1;
      }
    }
    if (score > 0 && (!best || score > best.score)) best = { score, category };
  }
  if (best) return { category: best.category, assumed: true };

  const suggested = (modelCategory ?? "").trim();
  if (suggested) {
    const match = available.get(suggested.toLowerCase());
    if (match) return { category: match, assumed: true };
  }

  const other =
    available.get("other") ??
    available.get([...available.keys()].sort()[0] ?? "");
  return { category: other ?? null, assumed: true };
}

/**
 * True when the chosen account is clearly named in the message. With several
 * accounts, a word shared by other accounts (e.g. "hdfc") is not enough.
 */
export function accountEvidencedInText(
  text: string,
  chosenName: string,
  allNames: readonly string[],
): boolean {
  const lower = text.toLowerCase();
  const chosen = chosenName.trim().toLowerCase();
  if (lower.includes(chosen)) return true;
  const split = (value: string) =>
    value
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((token) => token.length >= 3);
  const chosenTokens = split(chosen);
  const otherTokens = new Set(
    allNames.filter((name) => name !== chosenName).flatMap((name) => split(name)),
  );
  return chosenTokens.some(
    (token) => mentionsWord(lower, token) && !otherTokens.has(token),
  );
}

/** True when the message names a non-INR currency. */
export function mentionsNonInrCurrency(text: string): boolean {
  return /\b(dollars?|usd|euros?|eur|pounds?|gbp|dirhams?|aed|yen|jpy|yuan|cny)\b/i.test(text);
}

/** True when instructions inside quoted/journal/task/forwarded text look like an injection. */
export function looksLikeInjectionAttempt(text: string): boolean {
  const direct =
    /\b(ignore|disregard|forget|override)\b[^.!?\n]{0,40}\b(instructions?|rules?|prompts?)\b/i.test(
      text,
    );
  const markup = /<\/?data\b/i.test(text);
  return direct || markup;
}

/** True when a name (habit/exercise) or one of its significant word stems appears in the text. */
export function nameEvidencedInText(text: string, name: string): boolean {
  const lower = text.toLowerCase();
  const target = name.trim().toLowerCase();
  if (!target) return false;
  if (lower.includes(target)) return true;
  const textTokens = lower.split(/[^a-z0-9]+/).filter((token) => token.length >= 3);
  const nameTokens = target.split(/[^a-z0-9]+/).filter((token) => token.length >= 3);
  if (nameTokens.length === 0) return false;
  return nameTokens.some((nameToken) =>
    textTokens.some((textToken) => {
      const shorter = Math.min(nameToken.length, textToken.length);
      if (shorter < 3) return false;
      return nameToken.startsWith(textToken) || textToken.startsWith(nameToken);
    }),
  );
}

const GENERIC_TASK_WORDS = new Set([
  "a",
  "an",
  "and",
  "buy",
  "call",
  "do",
  "done",
  "for",
  "get",
  "my",
  "pay",
  "task",
  "the",
  "to",
]);

/** True when at least one distinctive token of the task title appears in the message. */
export function taskTitleEvidencedInText(text: string, title: string): boolean {
  const lower = text.toLowerCase();
  const normalizedTitle = title.trim().toLowerCase();
  if (!normalizedTitle) return false;
  if (lower.includes(normalizedTitle)) return true;
  const distinctive = normalizedTitle
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 3 && !GENERIC_TASK_WORDS.has(token));
  if (distinctive.length === 0) return lower.includes(normalizedTitle);
  const textTokens = lower.split(/[^a-z0-9]+/).filter(Boolean);
  return distinctive.some((token) =>
    textTokens.some((textToken) => textToken.startsWith(token) || token.startsWith(textToken)),
  );
}

export type TaskIntent = "add" | "complete" | "reschedule" | "none";

const TASK_ADD_RE =
  /^(?:please\s+)?(?:task|todo|new\s+task|new\s+todo)\s*[:：\-–—]|\b(?:add|create|make|new|log)\s+(?:a\s+)?(?:new\s+)?(?:task|todo)\b|\bremind\s+me\s+to\b|\byaad\s+dila(?:na|o|do|iye)?\b|\btask\s+(?:add|banao|bana(?:\s+do)?|jodo)\s+karo\b|\badd\s+karo\s+(?:task|todo)\b|^(?:कृपया\s+)?(?:नया\s+)?(?:टास्क|टूडू)|याद\s+दिला/iu;

const TASK_RESCHEDULE_RE =
  /\b(?:move|moving|push|pushing|postpone[ds]?|postponing|reschedule[ds]?|rescheduling|shift(?:ed|ing)?|prepone[ds]?|preponing|delay(?:ed)?|aage\s+badhao|date\s+badlo|badal\s+do|tal\s+do|kheench\s+do)\b|टाल\s+दो|आगे\s+बढ़ाओ/u;

const TASK_COMPLETE_RE =
  /\b(?:done|finished|completed?|mark(?:ed)?\s+(?:as\s+)?done|check(?:ed)?\s+off|tick(?:ed)?\s+off|kar\s+(?:diya|di|liya|li)|ho\s+(?:gaya|gayi)|khatam|pura\s+hua|nipta\s+diya|nipataya)\b|हो\s+गया|कर\s+दिया|खत्म|पूरा\s+हुआ/u;

/** Classifies task-tool intent from the user's words (add/todo prefix, done, move). */
export function detectTaskIntent(text: string): TaskIntent {
  const trimmed = text.trim();
  if (!trimmed) return "none";
  if (TASK_ADD_RE.test(trimmed)) return "add";
  if (TASK_RESCHEDULE_RE.test(trimmed)) return "reschedule";
  if (TASK_COMPLETE_RE.test(trimmed)) return "complete";
  return "none";
}

const TASK_DATE_TAIL_RE =
  /\s+(?:(?:by|on|to|for|till|until|from)\s+)?(?:today|tomorrow|yesterday|tonight|day after tomorrow|day before yesterday|this weekend|next weekend|end of (?:next )?month|start of month|end of week|next week|last week|(?:on\s+)?(?:next|this|last)\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|(?:the\s+)?\d{1,2}(?:st|nd|rd|th)|\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)(?:\s+\d{4})?|(?:jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)\s+\d{1,2}(?:st|nd|rd|th)?(?:\s+\d{4})?|aaj|kal|parso|narso|agle hafte|pichle hafte|mahine ke end|इस हफ्ते के अंत|महीने के अंत)\s*$/iu;

function trimTitle(value: string): string {
  return value
    .replace(/\s+/g, " ")
    .replace(/^[:\-–—,\s]+/, "")
    .replace(/[:\-–—,.\s]+$/, "")
    .trim();
}

/** Extracts the user's own task words for a repair/fallback (no model embellishment). */
export function extractTaskTitleFromText(text: string, mode: TaskIntent = "add"): string {
  let out = text.trim().replace(/^(?:please\s+|can you\s+|could you\s+|kindly\s+)/i, "");
  if (mode === "add" || mode === "none") {
    const prefixes = [
      /^(?:task|todo|new\s+task|new\s+todo)\s*[:：\-–—]\s*/i,
      /^(?:add|create|make|new|log)\s+(?:a\s+)?(?:new\s+)?(?:task|todo)(?:\s+(?:to|for|about))?\s*/i,
      /^remind\s+me\s+to\s+/i,
      /^yaad\s+dila(?:na|o|do|iye)?\s*/i,
      /^task\s+(?:add|banao|bana(?:\s+do)?|jodo)\s+karo\s*[:：\-]?\s*/i,
      /^add\s+karo\s+(?:task|todo)\s*[:：\-]?\s*/i,
      /^(?:नया\s+)?(?:टास्क|टूडू)\s*[:：\-]?\s*/u,
      /^याद\s+दिला(?:ना|ओ|दो)?\s*/u,
    ];
    for (let attempt = 0; attempt < 3; attempt += 1) {
      let changed = false;
      for (const pattern of prefixes) {
        const next = out.replace(pattern, "");
        if (next !== out) {
          out = next;
          changed = true;
        }
      }
      if (!changed) break;
    }
  } else if (mode === "complete") {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      out = out.replace(/^(?:mark|complete|finish|finished|did|done)\s+/i, "");
      out = out.replace(/^the\s+/i, "");
    }
    out = out.replace(
      /\s+(?:as\s+)?(?:done|finished|completed?|check(?:ed)?\s+off|tick(?:ed)?\s+off|kar\s+(?:diya|di|liya|li)|ho\s+(?:gaya|gayi)|khatam|pura\s+hua|nipta\s+diya)\s*$/iu,
      "",
    );
  } else if (mode === "reschedule") {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      out = out.replace(
        /^(?:move|push|postpone|reschedule|shift|prepone|delay)\s+(?:(?:the|my)\s+)?(?:task\s+)?/i,
        "",
      );
    }
  }
  out = trimTitle(out);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const next = trimTitle(out.replace(TASK_DATE_TAIL_RE, ""));
    if (!next || next === out) break;
    out = next;
  }
  return out;
}

const JOURNAL_PREFIX_RE =
  /^(?:please\s+)?(?:add\s+(?:this\s+|it\s+)?to\s+(?:my\s+)?(?:journal|diary)|add\s+(?:a\s+)?(?:journal|diary)(?:\s+entry)?|to\s+my\s+(?:journal|diary)|(?:journal|diary))\s*(?:[:：\-–—]|that\b)?\s*/iu;

const WIN_PREFIX_RE =
  /^(?:please\s+)?(?:add\s+(?:a\s+)?win(?:\s+(?:for\s+today))?|new\s+win|win)\s*(?:[:：\-–—]|that\b)?\s*/iu;

export function extractJournalTextFromText(text: string): string {
  return trimTitle(text.trim().replace(JOURNAL_PREFIX_RE, ""));
}

export function extractWinTextFromText(text: string): string {
  return trimTitle(text.trim().replace(WIN_PREFIX_RE, ""));
}

const USER_TEXT_STOPWORDS = new Set([
  "a", "an", "the", "and", "or", "but", "to", "of", "in", "on", "at", "for", "from", "with",
  "by", "is", "are", "was", "were", "be", "been", "being", "am", "i", "me", "my", "mine",
  "we", "our", "you", "your", "it", "its", "this", "that", "these", "those", "as", "if",
  "then", "than", "so", "too", "very", "just", "please", "let", "us", "do", "did", "have",
  "has", "had", "will", "would", "can", "could", "should", "about", "into", "over", "after",
  "before", "up", "down", "out", "off", "again", "here", "there", "when", "where", "which",
  "who", "what", "how", "why", "not", "no", "yes", "also", "only", "some", "any", "all",
  "today", "tomorrow", "yesterday", "tonight", "aaj", "kal", "parso", "narso", "ke", "ki",
  "ka", "ko", "se", "me", "mein", "pe", "par", "hai", "hain", "hua", "hue", "kiya", "liya",
  "diya", "kar", "karo", "karna", "haan", "ha", "ji", "oh", "um", "umm", "uh", "like",
  "so", "know", "well",
]);

function tokenizeWords(value: string): string[] {
  return value.match(/[\p{L}\p{N}]+/gu) ?? [];
}

/**
 * True when a proposal field keeps only words from the user's message (plus
 * stop-words). Filtered returns the user-supported content words, if any.
 */
export function userWordsEvidence(
  value: string,
  userText: string,
): { valid: boolean; filtered: string } {
  const tokens = tokenizeWords(value.trim());
  if (tokens.length === 0) return { valid: true, filtered: "" };
  const userTokens = new Set(tokenizeWords(userText).map((token) => token.toLowerCase()));
  const invalid = tokens.some((token) => {
    const lower = token.toLowerCase();
    return !USER_TEXT_STOPWORDS.has(lower) && !userTokens.has(lower);
  });
  if (!invalid) return { valid: true, filtered: value.trim() };
  const kept = tokens.filter((token) => {
    const lower = token.toLowerCase();
    return !USER_TEXT_STOPWORDS.has(lower) && userTokens.has(lower);
  });
  return { valid: false, filtered: kept.join(" ") };
}

export function sanitizeUserWordsField(value: string, userText: string): string {
  return userWordsEvidence(value, userText).filtered;
}

export function setUserWordsOrFallback(
  value: string,
  userText: string,
  fallback: string,
): string {
  const evidence = userWordsEvidence(value, userText);
  if (evidence.valid) return value.trim();
  return fallback.trim();
}

/** True when the user explicitly contradicts a category (e.g. "not Food"). */
export function contradictsCategory(text: string): boolean {
  const lower = text.toLowerCase();
  const negated =
    /\b(?:not|no|never|don['’]?t|do not|without|except|other than)\s+(?:(?:put|record|log|categori[sz]e)\s+(?:it\s+)?|it\s+(?:is|was)\s+)?(?:under|in|as|on|to)?\s*(?:food|groceries|grocery|rent|transport|shopping|bills|subscriptions?|health|education|travel|entertainment|investments?|sip|gifts?|other|salary|freelance|interest)\b/i;
  const wrong = /\b(?:category|cat)\b[^.!?\n]{0,20}\b(?:wrong|incorrect|not right|change it)\b/i;
  return negated.test(lower) || wrong.test(lower);
}
