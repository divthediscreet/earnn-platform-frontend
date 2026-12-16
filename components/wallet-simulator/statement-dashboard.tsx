'use client'

// Spending dashboard shown after a statement is parsed: headline numbers, where the money went
// (friendly groups -> categories -> transactions), top merchants, daily rhythm, plain-language insights
// and a searchable transaction list. Category totals come from the parser's spend_summary (same numbers the
// simulator receives); drill-down rows come from transactions_raw.

import { useMemo, useState } from 'react'
import { aed, aed2, prettify, groupFor, OTHER_GROUP, parseDate, fmtDay, dayKey, merchantOf, isInstalment, isSpendTxn, debitOf, type Txn } from './statement-utils'
import { ForeignSection } from './statement-foreign'
import { HabitsSection } from './statement-habits'
import { SpendBars } from './statement-bars'
import { StatementSummary } from './statement-summary'
import { RecurringSection } from './statement-recurring'
import { StatementBasics } from './statement-basics'
import { LowEarnSection, type FocusSpend } from './statement-low-earn'
import type { RewardMode } from '@/lib/wallet-simulator/api'
import type { useStatementReport } from './statement-rewards'
import { InstalmentPlanModal, InstalmentPlansModal, type InstalmentPlan } from './statement-instalments'

type SummaryRow = { earnn_category_granular_code: string | null; total_spend_aed: number; transaction_count?: number }

const card: React.CSSProperties = { background: 'white', border: '1px solid #D6E0F5', borderRadius: 16, padding: 'clamp(14px, 3vw, 22px)', marginBottom: 16 }
const h2: React.CSSProperties = { margin: '0 0 14px', fontSize: 16, fontWeight: 800, color: '#0D1828' }
const sub: React.CSSProperties = { fontSize: 12, color: '#5A6A85' }

function TxnRow({ t, last }: { t: Txn; last: boolean }) {
  const d = parseDate(t.transaction_date)
  const credit = !!t.credit_amount_aed && !t.debit_amount_aed
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 0', borderBottom: last ? 'none' : '1px solid #EEF3FF' }}>
      <div style={{ width: 52, fontSize: 12, color: '#5A6A85', flexShrink: 0 }}>{d ? fmtDay(d) : '—'}</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: '#0D1828', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={t.description_raw}>{merchantOf(t)}</div>
        {t.is_installment && <span style={{ fontSize: 10, fontWeight: 700, color: '#7A5B00', background: '#FFF8E6', borderRadius: 4, padding: '1px 6px' }}>Instalment</span>}
      </div>
      <div style={{ fontSize: 13, fontWeight: 700, color: credit ? '#00A67E' : '#0D1828', flexShrink: 0 }}>
        {credit ? '+' : ''}{aed2(credit ? t.credit_amount_aed! : t.debit_amount_aed || 0)}
      </div>
    </div>
  )
}

export function StatementDashboard({ review, fxFeePct, cardKnown, rewards, onPickCard, onFindCards, finding, salary, focusMode, cardId }: {
  review: any; fxFeePct?: number | null; cardKnown?: boolean
  /** the reward report for the user's card (shared with the Rewards view), for the purchases that earned little */
  rewards?: ReturnType<typeof useStatementReport>; onPickCard?: () => void
  onFindCards?: (focus: FocusSpend) => void; finding?: boolean
  salary?: number; focusMode?: RewardMode | null; cardId?: string | null
}) {
  const summary: SummaryRow[] = review.spend_summary || []
  const txns: Txn[] = review.transactions_raw || []
  const header: Record<string, any> = review.statement_header || {}
  const plans: InstalmentPlan[] = useMemo(() => (Array.isArray(header.instalment_plans) ? header.instalment_plans : []), [header.instalment_plans])
  const [openPlan, setOpenPlan] = useState<InstalmentPlan | null>(null)
  const [plansOpen, setPlansOpen] = useState(false)
  // an instalment row opens its plan; false when the row has no plan on this statement
  const openPlanByRef = (ref: string) => {
    const p = plans.find(x => x.plan_ref === ref)
    if (p) setOpenPlan(p)
    return !!p
  }

  const data = useMemo(() => {
    // category totals (parser's summary), then friendly groups
    const cats = new Map<string, { amount: number; count: number }>()
    for (const r of summary) {
      const code = (r.earnn_category_granular_code || 'unknown').trim().toLowerCase()
      const cur = cats.get(code) ?? { amount: 0, count: 0 }
      cur.amount += Number(r.total_spend_aed) || 0
      cur.count += Number(r.transaction_count) || 0
      cats.set(code, cur)
    }
    const total = [...cats.values()].reduce((s, c) => s + c.amount, 0)

    // Only spending counts: interest / profit, fees and payments are dropped (credits stay for the bill summary).
    const spendTxns = txns.filter(t => debitOf(t) <= 0 || isSpendTxn(t))
    const debits = spendTxns.filter(t => debitOf(t) > 0)
    const byCatTxns = new Map<string, Txn[]>()
    for (const t of debits) {
      const code = (t.earnn_category_granular_code || 'unknown').trim().toLowerCase()
      byCatTxns.set(code, [...(byCatTxns.get(code) ?? []), t])
    }
    for (const [, list] of byCatTxns) list.sort((a, b) => (b.debit_amount_aed || 0) - (a.debit_amount_aed || 0))

    const groups = new Map<string, { meta: typeof OTHER_GROUP; amount: number; count: number; cats: { code: string; amount: number; count: number }[] }>()
    for (const [code, v] of cats) {
      if (v.amount <= 0) continue
      const g = code === 'unknown' ? OTHER_GROUP : groupFor(code)
      const cur = groups.get(g.key) ?? { meta: g, amount: 0, count: 0, cats: [] }
      cur.amount += v.amount
      cur.count += v.count || (byCatTxns.get(code)?.length ?? 0)
      cur.cats.push({ code, amount: v.amount, count: v.count || (byCatTxns.get(code)?.length ?? 0) })
      groups.set(g.key, cur)
    }
    const groupList = [...groups.values()].sort((a, b) => b.amount - a.amount)
    groupList.forEach(g => g.cats.sort((a, b) => b.amount - a.amount))

    // merchants (from transactions, so it covers every purchase, not just the parser's top list)
    const mer = new Map<string, { amount: number; count: number }>()
    for (const t of debits) {
      if (isInstalment(t)) continue
      const k = merchantOf(t)
      const cur = mer.get(k) ?? { amount: 0, count: 0 }
      cur.amount += t.debit_amount_aed || 0
      cur.count += 1
      mer.set(k, cur)
    }
    const merchants = [...mer.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.amount - a.amount)

    // daily rhythm
    const days = new Map<string, { date: Date; amount: number }>()
    for (const t of debits) {
      const d = parseDate(t.transaction_date)
      if (!d) continue
      const k = dayKey(d)
      const cur = days.get(k) ?? { date: d, amount: 0 }
      cur.amount += t.debit_amount_aed || 0
      days.set(k, cur)
    }
    const dayList = [...days.values()].sort((a, b) => a.date.getTime() - b.date.getTime())
    const start = parseDate(header.statement_start_date) ?? dayList[0]?.date ?? null
    const end = parseDate(header.statement_end_date) ?? dayList[dayList.length - 1]?.date ?? null
    const spanDays = start && end ? Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400000) + 1) : Math.max(1, dayList.length)
    // fill every day in the span so quiet days show as gaps
    const series: { date: Date; amount: number }[] = []
    if (start && end && spanDays <= 62) {
      for (let i = 0; i < spanDays; i++) {
        const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)
        series.push({ date: d, amount: days.get(dayKey(d))?.amount ?? 0 })
      }
    }
    const dow = [0, 0, 0, 0, 0, 0, 0]
    for (const d of dayList) dow[d.date.getDay()] += d.amount

    const biggest = debits.reduce<Txn | null>((b, t) => (!b || (t.debit_amount_aed || 0) > (b.debit_amount_aed || 0) ? t : b), null)
    const credits = txns.reduce((s, t) => s + (t.credit_amount_aed || 0), 0)
    const fees = (Number(header.interest) || 0) + (Number(header.fee_and_other_charges) || 0)
    const instalments = debits.filter(t => t.is_installment).reduce((s, t) => s + (t.debit_amount_aed || 0), 0)

    return { total, spendTxns, debits, debitsTotal: debits.reduce((x, t) => x + (t.debit_amount_aed || 0), 0), groupList, byCatTxns, merchants, series, dow, spanDays, start, end, biggest, credits, fees, instalments, nDebits: debits.length || Number(review.transaction_count) || 0 }
  }, [summary, txns, header, review.transaction_count])

  const { total, spendTxns, debits, debitsTotal, groupList, byCatTxns, merchants, series, dow, spanDays, start, end, biggest, credits, fees, instalments, nDebits } = data
  if (total <= 0) return <StatementBasics header={header} />   // no purchases to analyse: the header's own facts

  const peakDay = series.reduce((m, d) => Math.max(m, d.amount), 0)
  const dowNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  const dowMax = Math.max(...dow)
  const topDow = dow.indexOf(dowMax)
  const periodText = start && end ? `${fmtDay(start)} – ${fmtDay(end)}` : null
  const chip = (active: boolean): React.CSSProperties => ({
    padding: '5px 12px', borderRadius: 20, fontSize: 12, fontWeight: 600, cursor: 'pointer',
    border: `1.5px solid ${active ? '#0E3785' : '#D6E0F5'}`, background: active ? '#EEF3FF' : 'white', color: active ? '#0E3785' : '#5A6A85',
  })

  return (
    <div style={{ marginBottom: 24 }}>
      <style>{`
        .sd-stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
        .sd-two { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
        .sd-grp:hover { background: #F8FAFF; }
        @media (max-width: 720px) { .sd-stats { grid-template-columns: 1fr 1fr; } .sd-two { grid-template-columns: 1fr; gap: 0; } }
      `}</style>

      {/* 1. summary */}
      <StatementSummary txns={spendTxns} header={header} plans={plans} onOpenPlans={() => setPlansOpen(true)} />

      {/* 1b. instalment plans: hidden until the Instalments tile is clicked; each plan opens its full details on top */}
      {plansOpen && <InstalmentPlansModal plans={plans} onOpen={setOpenPlan} onClose={() => setPlansOpen(false)} active={!openPlan} />}
      {openPlan && <InstalmentPlanModal plan={openPlan} onClose={() => setOpenPlan(null)} />}

      {/* 2. habits */}
      <HabitsSection txns={spendTxns} header={header} start={start} end={end} />

      {/* 3. top categories + top merchants (equal bar counts, one shared detail panel) */}
      <SpendBars debits={debits} total={debitsTotal} onOpenPlan={openPlanByRef} categories={review.top_categories} />

      {/* 3b. spend in foreign currencies, with the FX fee it probably carried */}
      <ForeignSection debits={debits} fxFeePct={fxFeePct} cardKnown={!!cardKnown} />

      {/* 4. likely recurring charges */}
      <RecurringSection debits={debits} />

      {/* 5. purchases this card rewarded at a reduced rate or not at all */}
      {rewards && <LowEarnSection state={rewards} transactions={txns} cardKnown={!!cardKnown} onPickCard={onPickCard} onFindCards={onFindCards} finding={finding} salary={salary ?? 0} mode={focusMode ?? null} cardId={cardId ?? null} />}
    </div>
  )
}
