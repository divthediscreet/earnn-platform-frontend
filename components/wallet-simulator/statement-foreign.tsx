'use client'

// Spend made in a currency other than AED. One row per currency with its total in AED; click a currency to see each transaction
// (original amount and currency, date, description). With the card known, the card's foreign-transaction fee (dim_cards
// forex_fee_pct) is applied to the AED totals to estimate what those transactions cost in fees.
//
// The AED amount on the statement is the billed amount, which already includes the fee, so the fee inside it is
//   fee = billed - billed / (1 + rate)        e.g. 79.54 at 3.14%: 79.54 - 79.54 / 1.0314 = 2.42
// This needs neither the original currency nor the exchange rate.

import { useState } from 'react'
import { aed, aed2, debitOf, fmtDay, isForeign, merchantOf, parseDate, type Txn } from './statement-utils'

const NAVY = '#0E3785'

/** The fee contained in a billed AED amount for a fee rate in percent. */
export const fxFeeInside = (billed: number, ratePct: number) => billed - billed / (1 + ratePct / 100)

export function ForeignSection({ debits, fxFeePct, cardKnown }: { debits: Txn[]; fxFeePct?: number | null; cardKnown: boolean }) {
  const [open, setOpen] = useState<string | null>(null)
  const rows = debits.filter(isForeign)
  if (rows.length === 0) return null

  const byCcy = new Map<string, Txn[]>()
  for (const t of rows) { const c = (t.currency_original || '').trim().toUpperCase(); byCcy.set(c, [...(byCcy.get(c) ?? []), t]) }
  const list = [...byCcy.entries()].map(([ccy, txns]) => {
    const billed = txns.reduce((s, t) => s + debitOf(t), 0)
    const original = txns.reduce((s, t) => s + (Number(t.amount_original_currency) || 0), 0)
    return { ccy, txns: [...txns].sort((a, b) => debitOf(b) - debitOf(a)), billed, original }
  }).sort((a, b) => b.billed - a.billed)
  const totalBilled = list.reduce((s, c) => s + c.billed, 0)

  const hasRate = typeof fxFeePct === 'number' && fxFeePct > 0
  const totalFee = hasRate ? fxFeeInside(totalBilled, fxFeePct!) : 0

  return (
    <section style={{ background: 'white', border: '1px solid #D6E0F5', borderRadius: 16, padding: 'clamp(14px, 3vw, 22px)', marginBottom: 16 }} aria-label="Foreign currency spend">
      <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: '#0D1828' }}>Spend in foreign currency</h3>
      <div style={{ fontSize: 12, color: '#5A6A85', margin: '2px 0 14px' }}>
        {rows.length} transaction{rows.length === 1 ? '' : 's'} in {list.length} currenc{list.length === 1 ? 'y' : 'ies'}, {aed(totalBilled)} in total. Tap a currency to see each one.
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {list.map(c => {
          const on = open === c.ccy
          const fee = hasRate ? fxFeeInside(c.billed, fxFeePct!) : null
          return (
            <div key={c.ccy} style={{ border: `1.5px solid ${on ? NAVY : '#D6E0F5'}`, borderRadius: 12, overflow: 'hidden' }}>
              <button type="button" onClick={() => setOpen(on ? null : c.ccy)} aria-expanded={on}
                style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '11px 14px', border: 'none', background: on ? '#EEF3FF' : 'white', cursor: 'pointer', textAlign: 'left' }}>
                <span style={{ fontSize: 14, fontWeight: 800, color: NAVY, minWidth: 44 }}>{c.ccy}</span>
                <span style={{ fontSize: 12, color: '#5A6A85', flex: 1 }}>
                  {c.txns.length} transaction{c.txns.length === 1 ? '' : 's'}{c.original > 0 ? ` · ${c.ccy} ${aed2(c.original)} originally` : ''}
                </span>
                {fee !== null && <span style={{ fontSize: 12, color: '#C0392B', whiteSpace: 'nowrap' }}>≈ {aed2(fee)} FX fee</span>}
                <span style={{ fontSize: 15, fontWeight: 800, color: '#0D1828', whiteSpace: 'nowrap' }}>{aed(c.billed)}</span>
                <span aria-hidden style={{ color: '#5A6A85', fontSize: 12 }}>{on ? '▲' : '▼'}</span>
              </button>
              {on && (
                <div style={{ overflowX: 'auto', borderTop: '1px solid #D6E0F5' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                    <thead><tr style={{ background: '#F8FAFF' }}>
                      {['Date', 'Description on statement', 'Transaction in foreign currency', 'Rate (1 AED =)', 'Billed (AED)'].map((h, i) => (
                        <th key={h} style={{ padding: '8px 10px', textAlign: i === 4 ? 'right' : 'left', fontSize: 10, fontWeight: 700, color: '#5A6A85', textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap', borderBottom: '1px solid #D6E0F5' }}>{h}</th>
                      ))}
                    </tr></thead>
                    <tbody>
                      {c.txns.map((t, i) => {
                        const d = parseDate(t.transaction_date)
                        return (
                          <tr key={i} style={{ background: i % 2 ? '#FAFBFF' : 'white' }}>
                            <td style={{ padding: '8px 10px', color: '#5A6A85', whiteSpace: 'nowrap' }}>{d ? fmtDay(d) : '—'}</td>
                            <td style={{ padding: '8px 10px', color: '#0D1828', minWidth: 200, overflowWrap: 'anywhere' }} title={merchantOf(t)}>{t.description_raw || '—'}</td>
                            <td style={{ padding: '8px 10px', color: NAVY, fontWeight: 600, whiteSpace: 'nowrap' }}>{c.ccy} {t.amount_original_currency != null ? aed2(Number(t.amount_original_currency)) : '—'}</td>
                            <td style={{ padding: '8px 10px', color: '#5A6A85', whiteSpace: 'nowrap' }}>{t.fx_rate_foreign_per_aed ? `${c.ccy} ${t.fx_rate_foreign_per_aed}` : '—'}</td>
                            <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 700, color: '#0D1828', whiteSpace: 'nowrap' }}>{aed2(debitOf(t))}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )
        })}
      </div>

      <div style={{ marginTop: 14, background: '#F8FAFF', borderRadius: 10, padding: '10px 14px', fontSize: 13, color: '#0D1828', lineHeight: 1.5 }}>
        {hasRate ? (
          <>
            Foreign transactions cost you about <b style={{ color: '#C0392B' }}>{aed2(totalFee)}</b> in FX fees ({fxFeePct}% on {aed(totalBilled)}).
            <div style={{ fontSize: 11, color: '#5A6A85', marginTop: 3 }}>
              The AED amount on your statement already includes the fee, so fee = billed − billed ÷ (1 + {fxFeePct}%). An estimate from your card&apos;s published fee.
            </div>
          </>
        ) : cardKnown ? (
          <span style={{ color: '#5A6A85' }}>We don&apos;t have a foreign transaction fee on file for your card, so the fee isn&apos;t estimated.</span>
        ) : (
          <span style={{ color: '#5A6A85' }}>Add your card above and we&apos;ll estimate the FX fee these transactions carried.</span>
        )}
      </div>
    </section>
  )
}
