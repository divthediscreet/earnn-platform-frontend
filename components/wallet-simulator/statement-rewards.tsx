'use client'

// Reward Intelligence: what the user's own card earned on this statement. Every figure comes from the Simulate engine through
// /api/simulator/statement-report; this file only lays it out. In the miles view no AED reward value is ever written.

import { useEffect, useMemo, useState } from 'react'
import { statementReport, type RewardGroupKey, type StatementReport, type StatementReportTxn } from '@/lib/wallet-simulator/api'
import { aed, aed2, fmtDay, merchantOf, parseDate, prettify, type Txn } from './statement-utils'

type Raw = Txn & { reward_candidate_aed?: number | null }

const NO_REFERENCE = 'The reward estimate for this statement is not available. Please upload it again.'

/** A result is shown only for the exact context it was calculated for: this statement's dataset, this card, this view. */
export function useStatementReport(statementRef: string | null, transactions: Raw[], cardId: string | null) {
  const [mode, setMode] = useState<'cashback' | 'miles'>('cashback')
  const hasSpend = useMemo(() => transactions.some(t => Number(t.reward_candidate_aed) > 0), [transactions])
  const [state, setState] = useState<{ key: string; report: StatementReport | null; error: string }>({ key: '', report: null, error: '' })
  const wanted = !!statementRef && !!cardId && hasSpend
  const key = JSON.stringify([statementRef, cardId, mode])

  useEffect(() => {
    if (!statementRef || !cardId || !hasSpend) return
    const ctrl = new AbortController()
    let live = true   // a response for a context the user has left is dropped, even if it was already on its way
    statementReport(statementRef, cardId, mode, ctrl.signal)
      .then(report => { if (live) setState({ key, report, error: '' }) })
      .catch(e => { if (live && e?.name !== 'AbortError') setState({ key, report: null, error: e?.message || 'The reward estimate could not be completed.' }) })
    return () => { live = false; ctrl.abort() }
  }, [statementRef, cardId, mode, hasSpend, key])

  const current = wanted && state.key === key
  const error = current ? state.error : !statementRef && !!cardId && hasSpend ? NO_REFERENCE : ''
  return { report: current ? state.report : null, error, loading: wanted && !current, hasSpend, setMode }
}

const num = (n: number) => (Math.abs(n) >= 100 ? Math.round(n).toLocaleString('en-AE') : aed2(n))
const programmeName = (r: StatementReport) => (r.programme ? prettify(r.programme) : 'points')

/** A reward in the view's unit. Points cards show points first, then their AED value. */
function amount(r: StatementReport, reward: number, points: number | null | undefined): string {
  if (r.view === 'miles') return `${Math.round(reward).toLocaleString('en-AE')} miles`
  if (points != null) return `${Math.round(points).toLocaleString('en-AE')} points · AED ${num(reward)}`
  return `AED ${num(reward)}`
}

const rateText = (r: StatementReport, rate: number) => r.view === 'miles'
  ? `${parseFloat((rate * 100).toFixed(1))} miles per AED 100`
  : `${parseFloat((rate * 100).toFixed(2))}%`

const GROUP_META: Record<RewardGroupKey, { label: string; note: string; color: string }> = {
  accelerated: { label: 'Accelerated', note: 'Earned a bonus rate', color: '#00A67E' },
  base: { label: 'Base', note: 'Earned the standard rate', color: '#0E3785' },
  penalized: { label: 'Low reward', note: 'Spend your card rewards at a reduced rate', color: '#B26A00' },
}

const box: React.CSSProperties = { background: 'white', border: '1px solid #D6E0F5', borderRadius: 16, padding: 'clamp(14px, 3vw, 22px)', marginBottom: 16 }
const muted: React.CSSProperties = { fontSize: 12, color: '#5A6A85', lineHeight: 1.5 }
const h3: React.CSSProperties = { margin: 0, fontSize: 18, fontWeight: 800, color: '#0D1828' }

function GroupRows({ report, rows, byId }: { report: StatementReport; rows: StatementReportTxn[]; byId: Map<string, Raw> }) {
  const [limit, setLimit] = useState(10)
  const th: React.CSSProperties = { padding: '8px 10px', textAlign: 'left', fontSize: 10, fontWeight: 700, color: '#5A6A85', textTransform: 'uppercase', borderBottom: '1px solid #D6E0F5', whiteSpace: 'nowrap' }
  const td: React.CSSProperties = { padding: '8px 10px', color: '#0D1828', verticalAlign: 'top' }
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
        <thead><tr style={{ background: '#F8FAFF' }}>{['Date', 'Merchant', 'Spend (AED)', 'Rate', 'Reward before caps'].map(h => <th key={h} style={th}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.slice(0, limit).map(t => {
            const raw = byId.get(t.transaction_id)
            const d = parseDate(raw?.transaction_date)
            return (
              <tr key={t.transaction_id} style={{ borderBottom: '1px solid #EEF3FF' }}>
                <td style={{ ...td, color: '#5A6A85', whiteSpace: 'nowrap' }}>{d ? fmtDay(d) : '—'}</td>
                <td style={{ ...td, minWidth: 180 }}>
                  <div style={{ fontWeight: 600 }}>{raw ? merchantOf(raw) : t.category_label ?? prettify(t.category)}</div>
                  <div style={{ fontSize: 11, color: '#5A6A85' }}>{t.category_label ?? prettify(t.category)}{t.condition ? ` · ${t.condition}` : ''}{t.cap_reached ? ' · a cap was reached' : ''}</div>
                </td>
                <td style={{ ...td, whiteSpace: 'nowrap' }}>{aed2(t.amount_aed)}</td>
                <td style={{ ...td, whiteSpace: 'nowrap' }}>{rateText(report, t.rate)}</td>
                <td style={{ ...td, fontWeight: 700, whiteSpace: 'nowrap' }}>{amount(report, t.reward_before_caps, report.points_per_aed != null ? t.reward_before_caps * report.points_per_aed : null)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {rows.length > limit && <button type="button" onClick={() => setLimit(l => l + 25)} style={{ marginTop: 8, background: 'none', border: 'none', color: '#0E3785', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>Show more ({rows.length - limit} left)</button>}
    </div>
  )
}

export function RewardIntelligence({ state, transactions, cardKnown, onPickCard }: {
  state: ReturnType<typeof useStatementReport>; transactions: Raw[]; cardKnown: boolean; onPickCard: () => void
}) {
  const [open, setOpen] = useState<RewardGroupKey | null>(null)
  const byId = useMemo(() => new Map(transactions.map(t => [t.transaction_id || '', t])), [transactions])
  const { report, error, loading, hasSpend, setMode } = state

  if (!cardKnown) return (
    <div style={box}>
      <h3 style={h3}>Which card is this statement for?</h3>
      <p style={muted}>Choose your card to see what it earned.</p>
      <button type="button" onClick={onPickCard} style={{ padding: '9px 16px', borderRadius: 8, border: 'none', background: '#0E3785', color: 'white', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>Choose my card</button>
    </div>
  )
  if (!hasSpend) return <div style={box}><div style={muted}>There are no purchases on this statement that earn rewards.</div></div>
  if (loading) return <div style={box} role="status"><div style={muted}>Estimating your rewards…</div></div>
  if (error || !report) return <div style={box}><div style={muted}>{error || 'The reward estimate could not be completed.'}</div></div>

  return (
    <div>
      <section style={box} aria-label="Estimated reward">
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#5A6A85' }}>ESTIMATED REWARD ON THIS STATEMENT</div>
            <div style={{ fontSize: 30, fontWeight: 800, color: '#00A67E', letterSpacing: '-0.5px' }}>{amount(report, report.total_reward, report.total_points)}</div>
            {report.programme && (report.total_points != null || report.program_type === 'miles') && <div style={muted}>{programmeName(report)}</div>}
          </div>
          {report.available_views.length > 1 && (
            <div role="group" aria-label="Show rewards as" style={{ display: 'flex', gap: 6, alignSelf: 'flex-start' }}>
              {report.available_views.map(v => (
                <button key={v} type="button" onClick={() => setMode(v === 'miles' ? 'miles' : 'cashback')} aria-pressed={report.view === v}
                  style={{ padding: '5px 12px', borderRadius: 20, fontSize: 12, fontWeight: 600, cursor: 'pointer', border: `1.5px solid ${report.view === v ? '#0E3785' : '#D6E0F5'}`, background: report.view === v ? '#EEF3FF' : 'white', color: report.view === v ? '#0E3785' : '#5A6A85' }}>
                  {v === 'miles' ? 'Miles' : 'Points & AED'}
                </button>
              ))}
            </div>
          )}
        </div>
        <div style={{ ...muted, marginTop: 8 }}>An estimate from your card&apos;s published reward rules. Your bank&apos;s figure may differ.</div>
        {report.other_spend_reward > 0 && <div style={muted}>Includes {amount(report, report.other_spend_reward, report.other_spend_points)} from other spend.</div>}
        {report.reward_limited_by_caps > 0 && <div style={{ ...muted, color: '#7A5B00' }}>Reward limited by caps: {amount(report, report.reward_limited_by_caps, report.reward_limited_by_caps_points)}.</div>}
      </section>

      {report.groups.length > 0 && (
        <section style={box} aria-label="Reward groups">
          <h3 style={h3}>How your spend earned</h3>
          <div style={{ ...muted, margin: '2px 0 12px' }}>
            Shares are of the {aed(report.shown_spend_aed)} of spend shown in these groups.
            {report.card_cap_shared_proportionally ? ' Your card’s monthly limit was reached, so each group shows its proportional share.' : ' Group rewards are after caps.'}
          </div>
          {report.groups.map(g => {
            const meta = GROUP_META[g.key]
            const on = open === g.key
            return (
              <div key={g.key} style={{ borderStyle: 'solid', borderWidth: '1.5px 1.5px 1.5px 4px', borderColor: `${on ? meta.color : '#D6E0F5'} ${on ? meta.color : '#D6E0F5'} ${on ? meta.color : '#D6E0F5'} ${meta.color}`, borderRadius: 12, marginBottom: 8, overflow: 'hidden' }}>
                <button type="button" onClick={() => setOpen(on ? null : g.key)} aria-expanded={on}
                  style={{ width: '100%', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, padding: '11px 14px', border: 'none', background: 'white', cursor: 'pointer', textAlign: 'left' }}>
                  <span style={{ flex: '1 1 160px' }}>
                    <b style={{ fontSize: 14, color: meta.color }}>{meta.label}</b>
                    <span style={{ display: 'block', fontSize: 11, color: '#5A6A85' }}>{meta.note}</span>
                  </span>
                  <span style={{ fontSize: 12, color: '#5A6A85' }}>{g.count} purchase{g.count === 1 ? '' : 's'} · {aed(g.spend_aed)} ({g.share_of_shown > 0 && g.share_of_shown < 0.005 ? '<1' : Math.round(g.share_of_shown * 100)}%) · {rateText(report, g.effective_rate)}</span>
                  <b style={{ fontSize: 14, color: '#0D1828' }}>{amount(report, g.reward, g.points)}</b>
                  <span aria-hidden style={{ fontSize: 12, color: '#5A6A85' }}>{on ? '▲' : '▼'}</span>
                </button>
                {on && (
                  <div style={{ padding: '0 14px 12px' }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                      {g.categories.map(c => <span key={c.code} style={{ background: '#EEF3FF', borderRadius: 20, padding: '4px 10px', fontSize: 12, color: '#0E3785' }}>{c.label ?? prettify(c.code)} · {aed(c.spend_aed)} · {amount(report, c.reward, c.points)}</span>)}
                    </div>
                    <GroupRows report={report} byId={byId} rows={report.transactions.filter(t => t.group === g.key).sort((a, b) => b.amount_aed - a.amount_aed)} />
                  </div>
                )}
              </div>
            )
          })}
        </section>
      )}

      {report.caps.length > 0 && (
        <section style={box} aria-label="Reward caps">
          <h3 style={{ ...h3, marginBottom: 10 }}>Your caps this statement</h3>
          {report.caps.map((c, i) => (
            <div key={i} style={{ marginBottom: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', fontSize: 12, color: '#0D1828' }}>
                <b>{c.kind === 'card' ? 'Card monthly limit' : prettify(c.label)}</b>
                <span>{amount(report, c.used, c.used_points)} of {amount(report, c.limit, c.limit_points)}{c.reached ? <b style={{ color: '#C0392B' }}> · reached</b> : ` · ${Math.round(c.used_pct)}%`}</span>
              </div>
              <div style={{ height: 8, borderRadius: 4, background: '#EEF3FF', marginTop: 4 }}>
                <div style={{ width: `${c.used_pct}%`, height: '100%', borderRadius: 4, background: c.reached ? '#C0392B' : '#0E3785' }} />
              </div>
            </div>
          ))}
          {report.spend_band_aed !== '≥0' && <div style={muted}>Your card&apos;s spend band for this statement: AED {report.spend_band_aed}.</div>}
        </section>
      )}

      {report.reduced && (
        <section style={{ ...box, borderColor: '#FFD0C8', background: '#FFF8F6' }} aria-label="Reduced rate spend">
          <h3 style={{ ...h3, fontSize: 15, color: '#C0392B' }}>Reduced rate spend</h3>
          <div style={muted}>{aed(report.reduced.spend_aed)} across {report.reduced.count} purchase{report.reduced.count === 1 ? '' : 's'} earned less than your card&apos;s standard rate: {(report.reduced.category_labels ?? report.reduced.categories.map(prettify)).join(', ')}.</div>
        </section>
      )}
    </div>
  )
}
