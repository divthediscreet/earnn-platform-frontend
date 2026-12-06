'use client'

// "Likely recurring charges": its own section. Detected from the merchant (known subscriptions), the merchant type
// (telecom / utilities) and repeated identical charges. Instalments are not shown here.

import { aed, aed2, codeOf, debitOf, groupFor, isInstalment, merchantOf, parseDate, SUB_CODES, SUB_NAMES, type Txn } from './statement-utils'

type Item = { name: string; amount: number; badge: string; tone: 'high' | 'possible' | 'plan'; note?: string }
const DAY = 86400000

export function detectRecurring(debits: Txn[]): Item[] {
  const items = new Map<string, Item>()
  const put = (it: Item) => { const prev = items.get(it.name); if (!prev || it.amount > prev.amount) items.set(it.name, it) }

  const rest = debits.filter(t => !isInstalment(t))
  // 2. known subscriptions
  for (const t of rest) {
    if (SUB_NAMES.test(`${merchantOf(t)} ${t.description_raw || ''}`) || SUB_CODES.test(codeOf(t))) put({ name: merchantOf(t), amount: debitOf(t), badge: 'High confidence', tone: 'high' })
  }
  // 3. telecom / utility style bills
  for (const t of rest) {
    if (/telecom|mobile|internet|utilit|electric|water|insurance/.test(codeOf(t))) put({ name: merchantOf(t), amount: debitOf(t), badge: 'Possible monthly bill', tone: 'possible' })
  }
  // 4. same merchant, same amount, repeated (everyday spend groups excluded)
  const seen = new Map<string, Txn[]>()
  rest.filter(t => debitOf(t) >= 15 && !['groceries', 'dining', 'transport'].includes(groupFor(codeOf(t)).key))
    .forEach(t => { const k = `${merchantOf(t)}|${debitOf(t)}`; seen.set(k, [...(seen.get(k) ?? []), t]) })
  for (const [, list] of seen) {
    if (list.length < 2) continue
    const ds = list.map(t => parseDate(t.transaction_date)).filter((d): d is Date => !!d).sort((a, b) => a.getTime() - b.getTime())
    if (ds.length >= 2 && (ds[ds.length - 1].getTime() - ds[0].getTime()) / DAY >= 20) put({ name: merchantOf(list[0]), amount: debitOf(list[0]), badge: 'Possible recurring', tone: 'possible' })
  }
  return [...items.values()].sort((a, b) => (a.tone === b.tone ? b.amount - a.amount : a.tone === 'high' ? -1 : b.tone === 'high' ? 1 : 0))
}

const BADGE = {
  high: { bg: '#E3F6EE', fg: '#0B7A5A' },
  possible: { bg: '#FFF8E6', fg: '#7A5B00' },
  plan: { bg: '#EEF3FF', fg: '#0E3785' },
}

export function RecurringSection({ debits }: { debits: Txn[] }) {
  const items = detectRecurring(debits)
  if (items.length === 0) return null
  const total = items.reduce((s, i) => s + i.amount, 0)
  return (
    <section style={{ background: 'white', border: '1px solid #D6E0F5', borderRadius: 16, padding: 'clamp(14px, 3vw, 22px)', marginBottom: 16 }}>
      <style>{`.sr-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 8px; }`}</style>
      <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: '#0D1828' }}>Likely recurring charges</h3>
      <div style={{ fontSize: 12, color: '#5A6A85', margin: '2px 0 14px' }}>Detected from merchant pattern and merchant type. Worth checking you still want each one.</div>
      <div className="sr-grid">
        {items.map(i => (
          <div key={i.name} style={{ border: '1px solid #D6E0F5', borderRadius: 10, padding: '9px 11px', display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
              <span aria-hidden style={{ width: 24, height: 24, borderRadius: 7, fontSize: 12, background: BADGE[i.tone].bg, color: BADGE[i.tone].fg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, flexShrink: 0 }}>{i.name.charAt(0).toUpperCase()}</span>
              <span style={{ fontSize: 12, fontWeight: 700, color: '#0D1828', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={i.name}>{i.name}</span>
            </div>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#0D1828' }}>AED {aed2(i.amount)}</div>
            <span style={{ alignSelf: 'flex-start', fontSize: 10, fontWeight: 700, borderRadius: 20, padding: '2px 8px', background: BADGE[i.tone].bg, color: BADGE[i.tone].fg }}>{i.badge}</span>
          </div>
        ))}
      </div>
      <div style={{ marginTop: 14, background: '#F8FAFF', borderRadius: 10, padding: '10px 14px', fontSize: 13, color: '#0D1828' }}>
        Recurring charges total: <b>{aed(total)}</b> in this statement{total > 0 ? <span style={{ color: '#5A6A85' }}> (about {aed(total * 12)} a year if they repeat every month)</span> : null}
      </div>
    </section>
  )
}
