// Shared helpers for the statement dashboard and the money-habits section.

export type Txn = {
  transaction_date?: string; description_raw?: string; merchant_name_clean?: string; parent_merchant?: string
  earnn_category_granular_code?: string | null; debit_amount_aed?: number | null; credit_amount_aed?: number | null; is_installment?: boolean
  /** purchase | interest_profit | adjustment | payment | fee ... (what the engine decided the row is) */
  event_type?: string | null
  /** Original currency of the transaction (AED when none) and its amount in that currency. */
  currency_original?: string | null; amount_original_currency?: number | null
  /** Units of the foreign currency per 1 AED, when the bank prints "(1 AED = USD 0.26392)" under the row. */
  fx_rate_foreign_per_aed?: number | null
  /** domestic | eu_uk | non_eu_uk | unknown */
  currency_group?: string | null
  /** What the merchant sells, kept even when a foreign purchase is counted as International. */
  industry_category_code?: string | null
  /** Source row on the statement, used to join a row to its reward. */
  transaction_id?: string | null
  /** What a refund or reversal on this statement gave back to this purchase, and what the purchase really cost (the engine's figures). */
  refunded_aed?: number | null; net_debit_aed?: number | null
  /** The Top categories bar this purchase belongs to, as the backend decided (key and name). */
  top_category_key?: string | null; top_category_label?: string | null
  /** An instalment whose purchase is on this same statement. */
  duplicate_instalment?: boolean
  /** Instalment rows: the plan this row pays (statement_header.instalment_plans) and which instalment it is. */
  plan_ref?: string | null; instalment_n?: number | null; instalment_count?: number | null
}

export const aed = (n: number) => `AED ${Math.round(n).toLocaleString('en-AE')}`
export const aed2 = (n: number) => n.toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const CODE_LABELS: Record<string, string> = { int_eu_uk: 'International (EU/UK)', int_non_eu_uk: 'International (other)' }
export const prettify = (code: string) => CODE_LABELS[code] ?? code.replace(/[_-]+/g, ' ').trim().replace(/\b\w/g, c => c.toUpperCase())

// Granular codes are too fine-grained to read at a glance, so they roll up into everyday groups.
export const GROUPS: { key: string; label: string; icon: string; color: string; test: RegExp }[] = [
  { key: 'international', label: 'International', icon: '🌍', color: '#4A5FC1', test: /^int_(non_)?eu_uk$/ },
  { key: 'groceries', label: 'Groceries', icon: '🛒', color: '#2E7D5B', test: /grocer|supermarket|hypermarket|convenience|butcher|bakery/ },
  { key: 'dining', label: 'Dining & Delivery', icon: '🍽️', color: '#D9822B', test: /qsr|restaurant|food|cafe|coffee|catering|dining|bar_|pub/ },
  { key: 'transport', label: 'Transport & Fuel', icon: '⛽', color: '#3B6FD4', test: /fuel|taxi|transit|parking|toll|ride|metro|car_|automobile|salik|petrol|ev_/ },
  { key: 'travel', label: 'Travel & Stays', icon: '✈️', color: '#7B4FB5', test: /hotel|airline|travel|flight|duty|resort|cruise|tour|visa|lodging/ },
  { key: 'shopping', label: 'Shopping', icon: '🛍️', color: '#C2477A', test: /retail|fashion|footwear|electronic|jewel|toy|florist|store|shop|apparel|department|gift|book|sport|furniture|home_supplies|beauty|cosmetic/ },
  { key: 'entertainment', label: 'Entertainment & Subscriptions', icon: '🎬', color: '#B8860B', test: /cinema|stream|leisure|game|music|entertain|subscription|gym|fitness|amusement|theme|event/ },
  { key: 'health', label: 'Health & Wellness', icon: '💊', color: '#1C9AA6', test: /health|pharm|hospital|clinic|dental|medical|salon|spa|optic/ },
  { key: 'housing', label: 'Housing & Property', icon: '🏠', color: '#A0522D', test: /real_estate|(^|_)rent(_|$)|property|housing|mortgage|realty|developer/ },
  { key: 'bills', label: 'Bills & Utilities', icon: '💡', color: '#5A6A85', test: /utilit|telecom|mobile|internet|insurance|government|tax|electric|water|bill|school|tuition|learning|education|municip/ },
  { key: 'services', label: 'Home & Services', icon: '🛠️', color: '#8B6B4A', test: /laundry|home_serv|professional|legal|equipment|rental|miscellaneous|charity|service/ },
]
export const OTHER_GROUP = { key: 'other', label: 'Everything Else', icon: '📦', color: '#8A94A6' }
export const INSTALMENT_GROUP = { key: 'instalment', label: 'Instalments', icon: '🧾', color: '#6B7A99' }
export const groupFor = (code: string) => GROUPS.find(g => g.test.test(code)) ?? OTHER_GROUP
export const codeOf = (t: Txn) => (t.earnn_category_granular_code || 'unknown').trim().toLowerCase()

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
export function parseDate(s?: string | null): Date | null {
  if (!s) return null
  const t = String(s).trim()
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m) return new Date(+m[1], +m[2] - 1, +m[3])
  m = t.match(/^(\d{1,2})[\/\-. ](\d{1,2})[\/\-. ](\d{2,4})/)
  if (m) return new Date(+m[3] < 100 ? 2000 + +m[3] : +m[3], +m[2] - 1, +m[1])
  m = t.match(/^(\d{1,2})[\/\-. ]([A-Za-z]{3})[A-Za-z]*[\/\-. ,]*(\d{2,4})/)
  if (m && MONTHS.includes(m[2].toLowerCase())) return new Date(+m[3] < 100 ? 2000 + +m[3] : +m[3], MONTHS.indexOf(m[2].toLowerCase()), +m[1])
  const d = new Date(t)
  return isNaN(d.getTime()) ? null : d
}
export const fmtDay = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
export const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
export const merchantOf = (t: Txn) => (t.parent_merchant || t.merchant_name_clean || t.description_raw || 'Unknown').trim()
/** What the row really cost: the debit less any refund or reversal the engine matched to it on this statement. */
export const debitOf = (t: Txn) => t.net_debit_aed != null ? Number(t.net_debit_aed) || 0 : Number(t.debit_amount_aed) || 0

/** Rows that are spending: purchases and instalment repayments. Interest / profit (Murabaha), fees (instalment fees too), VAT,
 *  payments, cash advances and bank adjustments (Wakala profit, bonus) are not spending. An instalment of a purchase that is on
 *  this statement is not counted a second time. */
export const isSpendTxn = (t: Txn) => { const e = (t.event_type || 'purchase').toLowerCase(); return e === 'purchase' || (e === 'instalment_repayment' && !t.duplicate_instalment) }
/** A spending row the engine could map to a category. Unmapped rows are never a named merchant or category: they sit in Others. */
export const isMapped = (t: Txn) => codeOf(t) !== 'unknown'
/** The row was made in a currency other than AED. */
export const isForeign = (t: Txn) => { const c = (t.currency_original || '').trim().toUpperCase(); return !!c && c !== 'AED' }

/** EMI / instalment rows: shown in the recurring section, never as a merchant. */
export const isInstalment = (t: Txn) => !!t.is_installment || /instal+ment|installment|\bemi\b/i.test(`${t.merchant_name_clean || ''} ${t.parent_merchant || ''} ${t.description_raw || ''}`)

export const SUB_NAMES = /netflix|spotify|apple\.com|itunes|icloud|google (one|storage)|youtube|disney|anghami|shahid|osn|prime video|amazon prime|chatgpt|openai|claude|adobe|microsoft 365|canva|linkedin|notion|dropbox|playstation|xbox|nintendo|careem plus|talabat pro|deliveroo plus/i
export const SUB_CODES = /stream|subscription|music|software|cloud|digital/
