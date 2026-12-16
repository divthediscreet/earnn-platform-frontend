'use client'

// What can still be shown when a statement has no purchases we could categorise (a quiet month, or a read that found no rows):
// the facts the statement header gives. Spending sections need transactions, so they are left out.

import { aed2, fmtDay, parseDate } from './statement-utils'

type Fact = { label: string; value: string; note?: string; tone?: 'good' | 'bad' }
const num = (v: unknown): number | null => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v))

export function StatementBasics({ header }: { header: Record<string, any> }) {
  const limit = num(header.total_credit_limit_aed), available = num(header.available_credit_limit_aed)
  const outstanding = num(header.outstanding_current_balance), due = num(header.total_amount_due_aed), minimum = num(header.minimum_payment_due_aed)
  const previous = num(header.previous_balance_aed), paid = num(header.payment_received_credit)
  const interest = num(header.interest), fees = num(header.fee_and_other_charges)
  const end = parseDate(header.statement_end_date || header.statement_generation_date), start = parseDate(header.statement_start_date)
  const dueDate = parseDate(header.payment_due_date)

  const month = end ? end.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) : null
  const period = start && end ? `${fmtDay(start)} – ${fmtDay(end)} ${end.getFullYear()}` : end ? `up to ${fmtDay(end)} ${end.getFullYear()}` : null
  // the amount owed; a small credit balance is money in the user's favour
  const owed = outstanding !== null ? Math.max(outstanding, 0) : null
  const used = limit && limit > 0 && owed !== null ? owed / limit : null

  const facts: Fact[] = []
  if (month) facts.push({ label: 'Statement month', value: month, note: period ?? undefined })
  if (limit !== null) facts.push({ label: 'Credit limit', value: `AED ${aed2(limit)}` })
  if (available !== null) facts.push({ label: 'Available credit', value: `AED ${aed2(available)}` })
  if (used !== null) facts.push({ label: 'Credit limit used', value: `${Math.round(used * 100)}%`, tone: used > 0.5 ? 'bad' : 'good',
    note: used > 0.3 ? 'Under 30% is the usual guide for a healthy credit score.' : 'Comfortably under the 30% guide.' })
  if (outstanding !== null) facts.push({ label: outstanding < 0 ? 'Credit balance' : 'Total outstanding', value: `AED ${aed2(Math.abs(outstanding))}`,
    note: outstanding < 0 ? 'The bank owes you this amount.' : undefined, tone: outstanding < 0 ? 'good' : undefined })
  if (due !== null) facts.push({ label: 'Total amount due', value: `AED ${aed2(due)}`, note: due === 0 ? 'Nothing to pay for this statement.' : undefined })
  if (minimum !== null && (due ?? 0) > 0) facts.push({ label: 'Minimum payment due', value: `AED ${aed2(minimum)}` })
  if (dueDate && (due ?? 0) > 0) facts.push({ label: 'Payment due date', value: `${fmtDay(dueDate)} ${dueDate.getFullYear()}` })
  if (previous !== null && previous !== 0) facts.push({ label: 'Previous balance', value: `AED ${aed2(Math.abs(previous))}`, note: previous < 0 ? 'A credit carried over.' : undefined })
  if (paid !== null && paid > 0) facts.push({ label: 'Payments received', value: `AED ${aed2(paid)}` })
  if ((interest ?? 0) > 0 || (fees ?? 0) > 0) facts.push({ label: 'Interest & fees', value: `AED ${aed2((interest ?? 0) + (fees ?? 0))}`, tone: 'bad' })
  else if (limit !== null) facts.push({ label: 'Interest & fees', value: 'AED 0.00', note: 'Nothing charged this statement.', tone: 'good' })

  return (
    <section aria-label="Statement basics" style={{ background: 'white', border: '1px solid #D6E0F5', borderRadius: 16, padding: 'clamp(14px, 3vw, 22px)', marginBottom: 16 }}>
      <style>{`.sb-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 10px; }`}</style>
      <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#0D1828' }}>Your statement at a glance</h2>
      <div style={{ fontSize: 13, color: '#5A6A85', margin: '4px 0 14px', lineHeight: 1.5 }}>
        We found no purchases on this statement to analyse, so the spending sections are not available. Here is what the statement itself tells us.
      </div>
      {facts.length > 0 ? (
        <div className="sb-grid">
          {facts.map(f => (
            <div key={f.label} style={{ background: '#F4F7FC', border: '1px solid #E3EAF8', borderRadius: 12, padding: '12px 14px', minWidth: 0 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#5A6A85', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{f.label}</div>
              <div style={{ fontSize: 20, fontWeight: 800, marginTop: 4, color: f.tone === 'bad' ? '#C0392B' : f.tone === 'good' ? '#00A67E' : '#0D1828' }}>{f.value}</div>
              {f.note && <div style={{ fontSize: 12, color: '#5A6A85', marginTop: 4, lineHeight: 1.4 }}>{f.note}</div>}
            </div>
          ))}
        </div>
      ) : (
        <div style={{ fontSize: 13, color: '#5A6A85' }}>This statement did not print any figures we could read.</div>
      )}
    </section>
  )
}
