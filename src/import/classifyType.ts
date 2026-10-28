/** Smart income/spend + category suggestions aligned to the I&E tax guideline. */

export type MoneyType = "income" | "expenditure";

/**
 * Category ids the Import brain uses.
 * Spend ids match the 2025 Income & Expenditure statement lines.
 */
export type BrainCategoryId =
  | "paycheck"
  | "deposit"
  | "refund"
  | "income"
  | "supplies-and-materials"
  | "vehicle-business-mileage"
  | "advertising"
  | "insurance-and-licenses"
  | "phone-and-internet"
  | "other-business-expenses"
  /** Everyday helpers that still roll into Other on the tax statement. */
  | "fees"
  | "sub"
  | "gen-exp"
  | "transfers"
  | "";

export type SmartGuess = {
  type: MoneyType;
  category: BrainCategoryId;
  reason: string;
};

const INCOME_RE =
  /\b(payroll|salary|salaries|wages|paycheck|paycheque|direct\s*dep(?:osit)?|dir\s*dep|dd\s*from|deposit(?!\s*return)|mobile\s*deposit|remote\s*deposit|refund|reimbursement|interest(?:\s+paid|\s+credit)?|dividend|tax\s*refund|irs\s*treas|stimulus|unemployment|benefit(?:s)?|pension|social\s*security|ssa\s*treas|child\s*support|venmo\s*cashout|cash\s*out|transfer\s*from|tfr\s*from|xfer\s*from|wire\s*in|incoming\s*wire|ach\s*credit|credit\s*memo|stripe\s*payout|shopify\s*payout|paypal\s*(?:transfer|credit)|gig\s*pay|bonus|commission|employer|adp\s*payroll|gusto|intuit\s*payroll|received\s*from|money\s*received|payment\s*received|cashback|cash\s*back|rewards?\s*redemption)\b/i;

const SPEND_RE =
  /\b(pos|purchase|purch|withdrawal|withdraw|atm|fee|charge|payment\s+to|paid\s+to|bill\s*pay|autopay|auto\s*pay|subscription|uber|lyft|doordash|grubhub|amazon|walmart|target|costco|grocery|groceries|supermarket|market|restaurant|cafe|coffee|gas\s*station|shell|chevron|exxon|mcdonald|starbucks|netflix|spotify|apple\.com\/bill|ach\s*debit|check\s*#|cheque|wire\s*out|outgoing|transfer\s*to|tfr\s*to|xfer\s*to|loan\s*pmt|mortgage|rent(?:\s*payment)?|insurance|utility|electric|comcast|verizon|t-mobile|overdraft|nsf|service\s*charge|debit\s*card|visa\s*purchase|mc\s*purchase|mastercard|visa\s*debit|point\s*of\s*sale|online\s*pmt|web\s*pmt|recurring)\b/i;

const CARD_PAYMENT_RE =
  /\b(payment\s*thank\s*you|online\s*payment|thank\s*you(?:\s*for)?\s*payment|autopay\s*payment)\b/i;

function classifyP2P(desc: string): MoneyType | null {
  const d = desc;

  if (
    /\b(?:zelle|venmo|cash\s*app|cashapp|paypal)\b.{0,48}\b(?:to|payment\s+to|paid\s+to|sent\s+to)\b/i.test(d) ||
    /\b(?:payment\s+to|paid\s+to|sent\s+to)\b.{0,48}\b(?:zelle|venmo|cash\s*app|cashapp|paypal)\b/i.test(d) ||
    /\b(?:venmo\s+payment|cashapp\s+payment|cash\s*app\s+payment)\b(?!.{0,24}\b(?:from|received)\b)/i.test(d) ||
    /\bsent\s+(?:via\s+)?(?:zelle|venmo|cash\s*app|cashapp)\b/i.test(d)
  ) {
    return "expenditure";
  }

  if (
    /\b(?:zelle|venmo|cash\s*app|cashapp|paypal)\b.{0,48}\bfrom\b/i.test(d) ||
    /\b(?:from|received(?:\s+from)?)\b.{0,48}\b(?:zelle|venmo|cash\s*app|cashapp|paypal)\b/i.test(d) ||
    /\bzelle\s+(?:payment|transfer|credit|pymt|pmt)\s+from\b/i.test(d) ||
    /\b(?:venmo|cash\s*app|cashapp)\s+(?:cashout|cash\s*out|transfer\s+from)\b/i.test(d) ||
    /\bpayment\s+received\b.{0,32}\b(?:zelle|venmo|cash\s*app|cashapp)\b/i.test(d)
  ) {
    return "income";
  }

  if (/\bzelle\b/i.test(d)) {
    if (/\bto\b/i.test(d) && !/\bfrom\b/i.test(d)) return "expenditure";
    return "income";
  }

  if (/\b(?:venmo|cash\s*app|cashapp)\b/i.test(d) && !/\b(?:purchase|payment\s+to|paid\s+to)\b/i.test(d)) {
    return "income";
  }

  return null;
}

export function classifyMoneyType(description: string, amountRaw: number): MoneyType {
  return smartGuess(description, amountRaw).type;
}

export function suggestCategory(description: string, type: MoneyType): BrainCategoryId {
  const desc = description.replace(/\s+/g, " ").trim();
  return categoryFor(desc, type);
}

export function smartGuess(description: string, amountRaw: number): SmartGuess {
  const desc = description.replace(/\s+/g, " ").trim();
  const upper = ` ${desc.toUpperCase()} `;

  const p2p = classifyP2P(desc);
  let type: MoneyType | null = p2p;

  if (!type) {
    if (/\bDR\b/.test(upper) || /\bDEBIT\b/.test(upper)) type = "expenditure";
    else if (/\bCR\b/.test(upper)) type = "income";
    else if (/\bCREDIT\b/.test(upper) && !/\bCREDIT\s+CARD\b/.test(upper)) type = "income";
  }

  if (!type) {
    const incomeHit = INCOME_RE.test(desc);
    const spendHit = SPEND_RE.test(desc) || CARD_PAYMENT_RE.test(desc);
    if (incomeHit && !spendHit) type = "income";
    else if (spendHit && !incomeHit) type = "expenditure";
    else if (incomeHit && spendHit) {
      type = /\b(payroll|salary|direct\s*dep|paycheck|deposit|refund|interest|dividend|payout|cashback|zelle|venmo|cash\s*app)\b/i.test(
        desc,
      )
        ? "income"
        : "expenditure";
    }
  }

  if (!type) {
    if (amountRaw < 0) type = "expenditure";
    else if (/\+\s*\$?\d/.test(desc) || /\bAMT\s*CR\b/i.test(desc)) type = "income";
    else type = "expenditure";
  }

  const category = categoryFor(desc, type);
  const reason = p2p ? `p2p:${p2p}` : category ? `cat:${category}` : `type:${type}`;
  return { type, category, reason };
}

function categoryFor(desc: string, type: MoneyType): BrainCategoryId {
  if (type === "income") {
    if (/\b(payroll|salary|wages|paycheck|adp|gusto|direct\s*dep|dir\s*dep)\b/i.test(desc)) return "paycheck";
    if (/\b(refund|reimbursement|tax\s*refund|cashback|interest|dividend)\b/i.test(desc)) return "refund";
    if (/\b(zelle|venmo|cash\s*app|cashapp|paypal|deposit|mobile\s*deposit|transfer\s*from)\b/i.test(desc)) {
      return "deposit";
    }
    return "income";
  }

  // P2P sends / card payments → Transfers (not a tax expense line)
  if (
    (/\b(?:zelle|venmo|cash\s*app|cashapp|paypal)\b/i.test(desc) &&
      (/\bto\b/i.test(desc) || /\bpayment\s+to\b/i.test(desc) || /\bsent\b/i.test(desc))) ||
    /\b(transfer\s*to|tfr\s*to|xfer\s*to|payment\s*thank\s*you|online\s*payment)\b/i.test(desc)
  ) {
    return "transfers";
  }

  // Advertising
  if (
    /\b(facebook\s*ads|meta\s*ads|google\s*ads|google\s*ads?|tiktok\s*ads|linkedin\s*ads|ads?\s*manager|advertising|marketing|promotion|boost\s*post|sponsored)\b/i.test(
      desc,
    )
  ) {
    return "advertising";
  }

  // Insurance and licenses
  if (
    /\b(geico|state\s*farm|progressive|allstate|nationwide|usaa|farmers\s*insurance|liberty\s*mutual|insurance|premium|dmv|license\s*fee|business\s*license|permit\s*fee|llc\s*fee|ein\s*fee)\b/i.test(
      desc,
    )
  ) {
    return "insurance-and-licenses";
  }

  // Phone and internet (business portion)
  if (
    /\b(verizon|at&?t|att\s*wireless|t-?mobile|tmobile|boost\s*mobile|boostmobile|comcast|xfinity|spectrum|cox|optimum|frontier|centurylink|google\s*fiber|phone|internet|wifi|broadband|cellular|wireless)\b/i.test(
      desc,
    )
  ) {
    return "phone-and-internet";
  }

  // Supplies and materials
  if (
    /\b(home\s*depot|homedepot|lowe'?s|lowes|harbor\s*freight|menards|ace\s*hardware|staples|office\s*depot|officemax|uline|grainger|supply|supplies|materials|hardware)\b/i.test(
      desc,
    )
  ) {
    return "supplies-and-materials";
  }

  // Vehicle / business mileage — gas, parking, rides for work
  if (
    /\b(gas\s*station|shell|chevron|exxon|mobil|bp\b|circle\s*k|wawa|speedway|costco\s*gas|fuel|gasoline|parking|toll|ez[\s-]?pass|sunpass|mileage|vehicle|auto\s*parts|jiffy\s*lube|oil\s*change|uber(?!\s*eats)|lyft)\b/i.test(
      desc,
    )
  ) {
    return "vehicle-business-mileage";
  }

  // Bank fees → Other business expenses (helper id for Import)
  if (
    /\b(service\s*charge|monthly\s*(?:service\s*)?fee|maintenance\s*fee|overdraft|nsf|atm\s*fee|wire\s*fee|foreign\s*transaction\s*fee|late\s*fee|convenience\s*fee|bank\s*fee)\b/i.test(
      desc,
    )
  ) {
    return "fees";
  }

  // Subscriptions → Other (helper)
  if (
    /\b(netflix|spotify|hulu|disney\+|disneyplus|youtube\s*premium|apple\.com\/bill|icloud|adobe|microsoft\s*365|office\s*365|dropbox|google\s*one|amazon\s*prime|prime\s*video|hbo|paramount\+|paramountplus|peacock|dashpass|subscription|membership|patreon|chatgpt|openai|anthropic|github\s*copilot)\b/i.test(
      desc,
    ) ||
    /\brecurring\b/i.test(desc)
  ) {
    return "sub";
  }

  // Everyday personal-ish spend → Gen Exp helper → Other on tax sheet
  if (
    /\b(mcdonald|starbucks|dunkin|chipotle|wendy'?s|taco\s*bell|subway|chick-fil-a|cafe|coffee|lunch|dinner|breakfast|restaurant|doordash|grubhub|uber\s*eats|postmates|grocery|groceries|safeway|kroger|whole\s*foods|trader\s*joe|aldi|publix|walmart|target|costco|sam'?s\s*club|amazon|pos\s*purchase|point\s*of\s*sale|visa\s*debit|debit\s*card)\b/i.test(
      desc,
    )
  ) {
    return "gen-exp";
  }

  return "other-business-expenses";
}

/** Short labels for the Import review pills. */
export function brainCategoryLabel(id: string): string {
  switch (id) {
    case "paycheck":
      return "Paycheck";
    case "deposit":
      return "Deposit";
    case "refund":
      return "Refund";
    case "income":
      return "Income";
    case "supplies-and-materials":
    case "supply":
      return "Supplies";
    case "vehicle-business-mileage":
      return "Vehicle";
    case "advertising":
      return "Advertising";
    case "insurance-and-licenses":
      return "Insurance";
    case "phone-and-internet":
      return "Phone/Net";
    case "other-business-expenses":
      return "Other biz";
    case "fees":
      return "Fees";
    case "sub":
      return "Sub";
    case "gen-exp":
      return "Gen Exp";
    case "transfers":
      return "Transfers";
    default:
      return "—";
  }
}

/** Cycle categories in Import — tax lines first, then helpers. */
export function nextBrainCategory(current: string, type: MoneyType): BrainCategoryId {
  const income: BrainCategoryId[] = ["paycheck", "deposit", "refund", "income", ""];
  const spend: BrainCategoryId[] = [
    "supplies-and-materials",
    "vehicle-business-mileage",
    "advertising",
    "insurance-and-licenses",
    "phone-and-internet",
    "other-business-expenses",
    "fees",
    "sub",
    "gen-exp",
    "transfers",
    "",
  ];
  const list = type === "income" ? income : spend;
  const i = list.indexOf(current as BrainCategoryId);
  const idx = i < 0 ? 0 : (i + 1) % list.length;
  return list[idx]!;
}
