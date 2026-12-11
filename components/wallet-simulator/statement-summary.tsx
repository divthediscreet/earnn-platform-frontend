'use client'

// One-row statement summary: total bill, how much of this statement is new spend vs instalments,
// the period the transactions cover, and the payment due date.

import { aed, debitOf, isInstalment, parseDate, type Txn } from './statement-utils'
import type { InstalmentPlan } from './statement-instalments'

const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0 }
const fullDate = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const NAVY = '#0E3785'
const INST = '#8B6BD6'

export function StatementSummary({ txns, header, plans = [], onOpenPlans }: {
  txns: Txn[]; header: Record<string, any>; plans?: InstalmentPlan[]; onOpenPlans?: () => void
}) {
  const debits = txns.filter(t => debitOf(t) > 0)
  const instalments = debits.filter(isInstalment).reduce((s, t) => s + debitOf(t), 0)
  const purchases = debits.reduce((s, t) => s + debitOf(t), 0)
  const newSpend = purchases - instalments
  const count = debits.length - debits.filter(isInstalment).length

  const billStated = num(header.total_amount_due_aed) || num(header.outstanding_current_balance)
  const bill = billStated > 0 ? billStated : purchases
  const rest = bill - purchases // carried balance, interest and fees, net of payments received

  // Some banks print only the statement date; the first transaction is then the best known start.
  const firstTxn = txns.map(t => parseDate(t.transaction_date)).filter((d): d is Date => !!d).sort((a, b) => a.getTime() - b.getTime())[0] ?? null
  const start = parseDate(header.statement_start_date) ?? firstTxn
  const end = parseDate(header.statement_end_date)
  const due = parseDate(header.payment_due_date)
  const daysLeft = due ? Math.ceil((due.getTime() - Date.now()) / 86400000) : null

  const cell: React.CSSProperties = { flex: '1 1 150px', minWidth: 0, padding: '4px 18px', borderLeft: '1px solid #E3EAF8' }
  const label: React.CSSProperties = { fontSize: 12, fontWeight: 600, color: '#5A6A85' }
  const note: React.CSSProperties = { fontSize: 11, color: '#9DAEC8', marginTop: 2 }
  const value: React.CSSProperties = { fontSize: 20, fontWeight: 800, color: '#0D1828', margin: '3px 0 0', letterSpacing: '-0.3px' }

  return (
    <section style={{ background: 'white', border: '1px solid #D6E0F5', borderRadius: 16, padding: 'clamp(14px, 3vw, 20px)', marginBottom: 16 }} aria-label="Statement summary">
      <style>{`.ss-row > div:first-child { border-left: none !important; padding-left: 0 !important; } @media (max-width: 720px) { .ss-row > div { border-left: none !important; padding: 8px 0 !important; border-top: 1px solid #EEF3FF; } .ss-row > div:first-child { border-top: none; } }`}</style>
      <div className="ss-row" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'stretch', rowGap: 6 }}>
        <div style={{ ...cell, flex: '1.3 1 190px' }}>
          <div style={label}>Total credit card bill</div>
          <div style={{ ...value, fontSize: 28, color: NAVY }}>{aed(bill)}</div>
          <div style={note}>{billStated > 0 ? 'Total amount due' : 'Total purchases (bill amount not found)'}</div>
        </div>
        <div style={cell}>
          <div style={label}>New spend</div>
          <div style={value}>{aed(newSpend)}</div>
          <div style={note}>{count > 0 ? `${count} purchase${count === 1 ? '' : 's'} · average ${aed(newSpend / count)}` : ' '}</div>
        </div>
        {(() => {
          const body = (
            <>
              <div style={label}>Instalments</div>
              <div style={{ ...value, color: instalments > 0 || plans.length > 0 ? INST : '#0D1828' }}>{aed(instalments > 0 ? instalments : plans.reduce((s, p) => s + (Number(p.instalment_amount_aed) || 0), 0))}</div>
              <div style={note}>{instalments > 0 ? `${Math.round((instalments / purchases) * 100)}% of purchases`
                : plans.length > 0 ? `${plans.length} plan${plans.length === 1 ? '' : 's'}, billed outside the transactions` : 'None on this statement'}</div>
              {plans.length > 0 && onOpenPlans && (
                <div style={{ fontSize: 11, fontWeight: 700, color: INST, marginTop: 4 }}>See {plans.length === 1 ? 'plan' : `all ${plans.length} plans`} ›</div>
              )}
            </>
          )
          // a tile with plans is a button that opens them in a popup; nothing is shown on the page until it is clicked
          return plans.length > 0 && onOpenPlans ? (
            <button type="button" onClick={onOpenPlans} aria-label="Show instalment plans" className="sd-grp"
              style={{ ...cell, textAlign: 'left', font: 'inherit', background: 'transparent', borderTop: 'none', borderRight: 'none', borderBottom: 'none', cursor: 'pointer' }}>
              {body}
            </button>
          ) : <div style={cell}>{body}</div>
        })()}
        <div style={cell}>
          <div style={label}>Transactions from</div>
          <div style={{ ...value, fontSize: 13, fontWeight: 700, lineHeight: 1.4 }}>
            <div>{start ? fullDate(start) : '—'} <span style={{ color: '#9DAEC8', fontWeight: 600 }}>to</span></div>
            <div>{end ? fullDate(end) : '—'}</div>
          </div>
        </div>
        <div style={cell}>
          <div style={label}>Payment due date</div>
          <div style={{ ...value, fontSize: 16, lineHeight: 1.35, color: daysLeft !== null && daysLeft >= 0 && daysLeft <= 5 ? '#C0392B' : '#0D1828' }}>{due ? fullDate(due) : 'Not found'}</div>
          {daysLeft !== null && daysLeft >= 0 && <div style={note}>{daysLeft === 0 ? 'Due today' : `In ${daysLeft} day${daysLeft === 1 ? '' : 's'}`}</div>}
        </div>
      </div>

      {purchases > 0 && (
        <div style={{ marginTop: 14 }}>
          <div style={{ display: 'flex', height: 10, borderRadius: 5, overflow: 'hidden', background: '#EEF3FF', gap: 2 }} role="img" aria-label="New spend versus instalments">
            <div style={{ width: `${(newSpend / purchases) * 100}%`, background: NAVY }} />
            {instalments > 0 && <div style={{ width: `${(instalments / purchases) * 100}%`, background: INST }} />}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 16px', marginTop: 6, fontSize: 11, color: '#5A6A85' }}>
            <span><i style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: NAVY, marginRight: 4 }} />New spend</span>
            {instalments > 0 && <span><i style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: INST, marginRight: 4 }} />Instalments</span>}
            {billStated > 0 && Math.abs(rest) >= 1 && (
              <span style={{ color: '#9DAEC8' }}>
                {rest > 0 ? `Bill also includes ${aed(rest)} from your previous balance, interest and fees.` : `${aed(-rest)} of purchases were already paid off or credited.`}
              </span>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
