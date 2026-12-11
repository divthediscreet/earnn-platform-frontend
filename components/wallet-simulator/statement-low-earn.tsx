'use client'

// "Could these have earned more?": the purchases this card rewarded at a reduced rate or not at all, from the same Simulate
// report as the Rewards view (useStatementReport). Written as a second look, never as a telling-off: what earned little, why,
// and where to look next. In the miles view no AED reward value is written.

import { useMemo, useState } from 'react'
import type { StatementReport, StatementReportTxn } from '@/lib/wallet-simulator/api'
import type { useStatementReport } from './statement-rewards'
import { aed, aed2, fmtDay, merchantOf, parseDate, prettify, type Txn } from './statement-utils'

const AMBER = '#B26A00'
const AMBER_BG = '#FFF6E5'
const box: React.CSSProperties = { background: 'white', border: '1px solid #D6E0F5', borderRadius: 16, padding: 'clamp(14px, 3vw, 22px)', marginBottom: 16 }

type Row = StatementReportTxn & { raw?: Txn }
type Group = { code: string; rows: Row[]; spend: number; reward: number; noReward: boolean; rate: number }

const isLow = (t: StatementReportTxn) => t.excluded || t.group === 'penalized'
const pct = (r: number) => `${parseFloat((r * 100).toFixed(2))}%`

function units(rep: StatementReport, n: number): string {
  if (rep.view === 'miles') return `${Math.round(n).toLocaleString('en-AE')} miles`
  return `AED ${Math.abs(n) >= 100 ? Math.round(n).toLocaleString('en-AE') : aed2(n)}`
}
const rateText = (rep: StatementReport, rate: number) => rep.view === 'miles' ? `${parseFloat((rate * 100).toFixed(1))} miles per AED 100` : pct(rate)

export function LowEarnSection({ state, transactions, cardKnown, onPickCard }: {
  state: ReturnType<typeof useStatementReport>; transactions: Txn[]; cardKnown: boolean; onPickCard?: () => void
}) {
  const [open, setOpen] = useState<string | null>(null)
  const rep = state.report

  const data = useMemo(() => {
    if (!rep) return null
    const byId = new Map(transactions.filter(t => t.transaction_id).map(t => [String(t.transaction_id), t]))
    const low: Row[] = rep.transactions.filter(isLow).map(t => ({ ...t, raw: byId.get(String(t.transaction_id)) }))
    const others = rep.transactions.filter(t => !isLow(t))
    const groups = new Map<string, Group>()
    for (const r of low) {
      const g = groups.get(r.category) ?? { code: r.category, rows: [], spend: 0, reward: 0, noReward: true, rate: 0 }
      g.rows.push(r); g.spend += r.amount_aed; g.reward += r.reward
      if (!r.excluded && r.rate > 0) g.noReward = false
      groups.set(r.category, g)
    }
    const list = [...groups.values()].map(g => ({ ...g, rate: g.spend > 0 ? g.reward / g.spend : 0, rows: g.rows.sort((a, b) => b.amount_aed - a.amount_aed) }))
      .sort((a, b) => b.spend - a.spend)
    const spend = low.reduce((s, r) => s + r.amount_aed, 0)
    const reward = low.reduce((s, r) => s + r.reward, 0)
    const otherSpend = others.reduce((s, r) => s + r.amount_aed, 0)
    const otherReward = others.reduce((s, r) => s + r.reward, 0)
    const allSpend = spend + otherSpend
    return { list, count: low.length, spend, reward, share: allSpend > 0 ? spend / allSpend : 0, otherRate: otherSpend > 0 ? otherReward / otherSpend : null }
  }, [rep, transactions])

  if (!state.hasSpend) return null
  if (!cardKnown) {
    return (
      <section style={box} aria-label="Purchases that earned little">
        <Title />
        <div style={{ fontSize: 13, color: '#5A6A85', margin: '6px 0 12px' }}>Tell us which card this statement is for and we will show which purchases earned little on it.</div>
        {onPickCard && <button type="button" onClick={onPickCard} style={{ border: '1.5px solid #0E3785', background: 'white', color: '#0E3785', borderRadius: 10, padding: '8px 14px', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>Choose my card</button>}
      </section>
    )
  }
  if (state.loading) {
    return <section style={box} aria-label="Purchases that earned little"><Title /><div style={{ fontSize: 13, color: '#5A6A85', marginTop: 6 }}>Checking every purchase against your card&apos;s rules…</div></section>
  }
  if (!rep || !data) return null

  if (data.count === 0) {
    return (
      <section style={box} aria-label="Purchases that earned little">
        <Title />
        <div style={{ marginTop: 10, background: '#E3F6EE', color: '#0B7A5A', borderRadius: 12, padding: '12px 14px', fontSize: 13, fontWeight: 600 }}>
          Good news: every purchase on this statement earned at least your card&apos;s standard rate. Nothing to change here.
        </div>
      </section>
    )
  }

  return (
    <section style={box} aria-label="Purchases that earned little">
      <Title />
      <div style={{ fontSize: 13, color: '#5A6A85', margin: '4px 0 14px', lineHeight: 1.5 }}>
        Your {rep.card_name} rewards some kinds of spend at a reduced rate, or not at all. These {data.count} purchase{data.count === 1 ? '' : 's'} fell into that group.
        Worth a second look: another card may reward them better.
      </div>

      {/* the headline: what was spent here, and what it earned */}
      <div className="sd-stats" style={{ gridTemplateColumns: 'repeat(3, 1fr)', marginBottom: 14 }}>
        <Stat label="You spent" value={aed(data.spend)} note={`${data.count} purchase${data.count === 1 ? '' : 's'} · ${Math.round(data.share * 100)}% of your spend`} />
        <Stat label="It earned" value={units(rep, data.reward)} note={data.spend > 0 ? `${rateText(rep, data.reward / data.spend)} on average` : ''} tone="amber" />
        <Stat label="Your other purchases earned" value={data.otherRate != null ? rateText(rep, data.otherRate) : '—'} note="on average, on this same card" tone="green" />
      </div>

      {/* one row per kind of spend, each opening its purchases */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {data.list.map(g => {
          const isOpen = open === g.code
          return (
            <div key={g.code} style={{ border: '1px solid #E3EAF8', borderRadius: 12, overflow: 'hidden' }}>
              <button type="button" onClick={() => setOpen(isOpen ? null : g.code)} aria-expanded={isOpen} className="sd-grp"
                style={{ width: '100%', display: 'grid', gridTemplateColumns: '1fr auto', gap: '4px 12px', alignItems: 'center', textAlign: 'left', padding: '12px 14px', border: 'none', background: 'white', cursor: 'pointer' }}>
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 15, fontWeight: 800, color: '#0D1828' }}>{prettify(g.code)}</span>
                  <span style={{ display: 'inline-block', marginTop: 4, fontSize: 11, fontWeight: 700, color: AMBER, background: AMBER_BG, borderRadius: 999, padding: '2px 8px' }}>
                    {g.noReward ? 'Earns no reward on this card' : `Earns only ${rateText(rep, g.rate)} on this card`}
                  </span>
                </span>
                <span style={{ textAlign: 'right' }}>
                  <span style={{ display: 'block', fontSize: 15, fontWeight: 800, color: '#0D1828' }}>{aed(g.spend)}</span>
                  <span style={{ display: 'block', fontSize: 11, color: '#5A6A85' }}>{g.rows.length} purchase{g.rows.length === 1 ? '' : 's'} · earned {units(rep, g.reward)} {isOpen ? '▴' : '▾'}</span>
                </span>
              </button>
              {isOpen && (
                <div style={{ borderTop: '1px solid #EEF3FF', padding: '4px 14px 10px', background: '#FBFCFF' }}>
                  {g.rows.map(r => {
                    const d = parseDate(r.raw?.transaction_date)
                    return (
                      <div key={r.transaction_id} style={{ display: 'grid', gridTemplateColumns: '56px 1fr auto', gap: 10, alignItems: 'baseline', padding: '7px 0', borderBottom: '1px dashed #E3EAF8', fontSize: 13 }}>
                        <span style={{ color: '#9DAEC8', fontSize: 12 }}>{d ? fmtDay(d) : ''}</span>
                        <span style={{ color: '#0D1828', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.raw ? merchantOf(r.raw) : prettify(r.category)}</span>
                        <span style={{ textAlign: 'right' }}>
                          <b style={{ color: '#0D1828' }}>AED {aed2(r.amount_aed)}</b>
                          <span style={{ display: 'block', fontSize: 11, color: AMBER }}>earned {units(rep, r.reward)}</span>
                        </span>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
      </div>

      <div style={{ marginTop: 14, background: '#F8FAFF', borderRadius: 12, padding: '12px 14px', fontSize: 13, color: '#0D1828', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <span><b>Next time:</b> paying for these with a card that rewards them could earn more.</span>
        <a href="/find-my-best-cards" style={{ fontWeight: 700, color: '#0E3785', textDecoration: 'none', whiteSpace: 'nowrap' }}>Find a better card ›</a>
      </div>
    </section>
  )
}

function Title() {
  return (
    <div>
      <div style={{ fontSize: 11, fontWeight: 700, color: AMBER, letterSpacing: '0.05em', textTransform: 'uppercase' }}>A second look</div>
      <h3 style={{ margin: '2px 0 0', fontSize: 18, fontWeight: 800, color: '#0D1828' }}>Could these purchases have earned more?</h3>
    </div>
  )
}

function Stat({ label, value, note, tone }: { label: string; value: string; note?: string; tone?: 'amber' | 'green' }) {
  const bg = tone === 'amber' ? AMBER_BG : tone === 'green' ? '#E3F6EE' : '#F8FAFF'
  const fg = tone === 'amber' ? AMBER : tone === 'green' ? '#0B7A5A' : '#0D1828'
  return (
    <div style={{ background: bg, borderRadius: 12, padding: '10px 14px', minWidth: 0 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: '#5A6A85' }}>{label}</div>
      <div style={{ fontSize: 20, fontWeight: 800, color: fg }}>{value}</div>
      {note && <div style={{ fontSize: 11, color: '#5A6A85' }}>{note}</div>}
    </div>
  )
}
