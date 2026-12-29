'use client'

// "Missed rewards": the purchases this card rewarded at a reduced rate or not at all, from the same Simulate
// report as the raw-data Rewards tab (useStatementReport). "Potential" and "missed" come from the wallet engine run on
// those purchases only (useFocusComparison), the same run "Find me a better card for these" shows.
// In the miles view no AED reward value is written.

import { useMemo, useState } from 'react'
import type { RewardMode, StatementReport, StatementReportTxn, Wallet } from '@/lib/wallet-simulator/api'
import { useFocusComparison } from './focus-compare'
import type { useStatementReport } from './statement-rewards'
import { aed, aed2, fmtDay, merchantOf, parseDate, prettify, type Txn } from './statement-utils'
import { isSameCard, worthSwitching } from './worth-switching'

const RED = '#B3261E'
const RED_BG = '#FDECEC'
const GREEN = '#1D9E75'
const box: React.CSSProperties = { background: 'white', border: '1px solid #D6E0F5', borderRadius: 16, padding: 'clamp(14px, 3vw, 22px)', marginBottom: 16 }

type Row = StatementReportTxn & { raw?: Txn }
type Group = { label: string; rows: Row[]; spend: number; reward: number; noReward: boolean; rate: number }

const isLow = (t: StatementReportTxn) => t.excluded || t.group === 'penalized'
const pct = (r: number) => `${parseFloat((r * 100).toFixed(2))}%`

function units(rep: StatementReport, n: number): string {
  if (rep.view === 'miles') return `${Math.round(n).toLocaleString('en-AE')} miles`
  return `AED ${Math.abs(n) >= 100 ? Math.round(n).toLocaleString('en-AE') : aed2(n)}`
}
const rateText = (rep: StatementReport, rate: number) => rep.view === 'miles' ? `${parseFloat((rate * 100).toFixed(1))} miles per AED 100` : pct(rate)

/** The purchases that earned little, as spend by category: what "Find me a better card for these" simulates. */
export type FocusSpend = { spend_summary: { earnn_category_granular_code: string; merchant: string; total_spend_aed: number }[]; amount_aed: number; categories: string[] }

export function LowEarnSection({ state, transactions, cardKnown, onPickCard, onFindCards, finding, salary, mode, cardId }: {
  state: ReturnType<typeof useStatementReport>; transactions: Txn[]; cardKnown: boolean; onPickCard?: () => void
  /** run the card search on these purchases only */
  onFindCards?: (focus: FocusSpend) => void; finding?: boolean
  salary: number; mode: RewardMode | null; cardId: string | null
}) {
  const [open, setOpen] = useState<string | null>(null)
  const rep = state.report

  const data = useMemo(() => {
    if (!rep) return null
    const byId = new Map(transactions.filter(t => t.transaction_id).map(t => [String(t.transaction_id), t]))
    const low: Row[] = rep.transactions.filter(isLow).map(t => ({ ...t, raw: byId.get(String(t.transaction_id)) }))
    const groups = new Map<string, Group>()
    for (const r of low) {
      // one box per display label from the categories table, so categories that share a label are added together
      const label = r.category_label ?? prettify(r.category)
      const g = groups.get(label) ?? { label, rows: [], spend: 0, reward: 0, noReward: true, rate: 0 }
      g.rows.push(r); g.spend += r.amount_aed; g.reward += r.reward
      if (!r.excluded && r.rate > 0) g.noReward = false
      groups.set(label, g)
    }
    const list = [...groups.values()].map(g => ({ ...g, rate: g.spend > 0 ? g.reward / g.spend : 0, rows: g.rows.sort((a, b) => b.amount_aed - a.amount_aed) }))
      .sort((a, b) => b.spend - a.spend)
    const spend = low.reduce((s, r) => s + r.amount_aed, 0)
    const reward = low.reduce((s, r) => s + r.reward, 0)
    // what the engine is asked about: these purchases only, as spend by category and merchant
    const byKey = new Map<string, { earnn_category_granular_code: string; merchant: string; total_spend_aed: number }>()
    for (const r of low) {
      const code = r.raw?.earnn_category_granular_code || r.category
      const merchant = String(r.raw?.parent_merchant || r.raw?.merchant_name_clean || '').slice(0, 80)
      const row = byKey.get(`${code}\n${merchant}`) ?? { earnn_category_granular_code: code, merchant, total_spend_aed: 0 }
      row.total_spend_aed += r.amount_aed
      byKey.set(`${code}\n${merchant}`, row)
    }
    const summary = [...byKey.values()].map(r => ({ ...r, total_spend_aed: Math.round(r.total_spend_aed * 100) / 100 }))
    return { list, count: low.length, spend, reward, summary }
  }, [rep, transactions])
  const compare = useFocusComparison(data?.summary ?? null, salary, mode, cardId)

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

  // the engine's figures, in whole miles or dirhams
  const miles = mode === 'miles'
  const amt = (n: number) => miles ? `${Math.round(n).toLocaleString('en-AE')} miles` : `AED ${Math.round(n).toLocaleString('en-AE')}`
  const ready = compare.status === 'ready' && compare.current ? { best: compare.best, current: compare.current } : null
  const got = ready ? Math.round(ready.current.monthly_reward_aed) : 0
  const missed = ready ? Math.max(0, Math.round(ready.best.monthly_reward_aed - ready.current.monthly_reward_aed)) : 0
  // one rule with the hero: the gain counts when it reaches max(AED 30, 10% of what the card earns on the whole statement)
  const sameUnit0 = (rep.view === 'miles') === (mode === 'miles')
  const statementReward = sameUnit0 ? rep.transactions.reduce((s, t) => s + (t.reward || 0), 0) : (ready?.current.monthly_reward_aed ?? 0)
  const sameCard = isSameCard(ready?.best, cardId)
  const bigMiss = !!ready && !sameCard && worthSwitching(missed, statementReward, miles ? 'miles' : 'cashback')
  // rounded after multiplying, not before
  const yearly = ready ? Math.round(Math.abs((ready.best.monthly_reward_aed - ready.current.monthly_reward_aed) * 12)) : 0
  const times = got > 0 ? Math.round((got + missed) / got) : 0
  const sameUnit = (rep.view === 'miles') === miles // the per-purchase figures come from the report, in its own unit
  const codesOf = (g: Group) => new Set(g.rows.map(r => r.raw?.earnn_category_granular_code || r.category))
  const onLines = (w: Wallet, codes: Set<string>) => w.allocation.reduce((s, l) => s + (codes.has(l.line_id) ? l.monthly_reward_aed : 0), 0)
  const gainOf = (g: Group) => ready ? Math.round(onLines(ready.best, codesOf(g)) - onLines(ready.current, codesOf(g))) : 0

  const shown = data.list.find(g => g.label === open) ?? null
  const findCards = () => onFindCards?.({ spend_summary: data.summary, amount_aed: data.spend, categories: data.list.map(g => g.label) })

  return (
    <section style={box} aria-label="Purchases that earned little">
      <style>{`
        .sl-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 8px; }
        .sl-top { display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 3fr); gap: 10px; }
        .sl-fly { animation: sl-fly 2.4s ease-out infinite; }
        .sl-bob { animation: sl-bob 2.4s ease-in-out infinite; }
        @keyframes sl-fly { 0% { transform: translate(-14px, 14px); opacity: 0; } 25% { opacity: 1; } 80% { opacity: 1; } 100% { transform: translate(12px, -12px); opacity: 0; } }
        @keyframes sl-bob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(3px); } }
        @media (max-width: 640px) { .sl-top { grid-template-columns: minmax(0, 1fr); } }
        @media (prefers-reduced-motion: reduce) { .sl-fly, .sl-bob { animation: none; } }
      `}</style>

      {/* 1. what is missed (70%), and the potential (30%) */}
      <div className={bigMiss ? 'sl-top' : undefined}>
        <div style={{ position: 'relative', overflow: 'hidden', background: bigMiss ? 'linear-gradient(135deg, #FDECEC 0%, #FFF4E5 100%)' : '#F4F7FC', border: bigMiss ? '1px solid #F6C9C4' : '1px solid #E3EAF8', borderRadius: 14, padding: '14px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <div style={{ flex: '1 1 200px', minWidth: 0 }}>
            <span style={{ display: 'inline-block', background: bigMiss ? RED : '#5A6A85', color: 'white', borderRadius: 999, padding: '3px 10px', fontSize: 11, fontWeight: 800, letterSpacing: '0.04em' }}>{bigMiss ? 'OH NO!' : 'SMALL GAP'}</span>
            <div style={{ fontSize: 13, fontWeight: 700, color: bigMiss ? RED : '#0D1828', marginTop: 8 }}>{aed(data.spend)} of your spend {data.reward > 0 ? 'barely earned anything' : 'earned nothing'}</div>
            {bigMiss ? (
              <>
                <div style={{ fontSize: 'clamp(34px, 6vw, 46px)', fontWeight: 900, color: RED, letterSpacing: '-1px', lineHeight: 1.1, marginTop: 2 }}>{amt(missed)}</div>
                <div style={{ fontSize: 14, fontWeight: 800, color: '#0D1828' }}>You missed this much 💸</div>
                <div style={{ display: 'inline-block', marginTop: 8, background: 'white', borderRadius: 8, padding: '4px 10px', fontSize: 12, color: '#5A6A85' }}>About <b style={{ color: RED }}>{amt(yearly)}</b> a year, if every month looks like this</div>
              </>
            ) : (
              <div style={{ fontSize: 12, color: '#5A6A85', marginTop: 4, lineHeight: 1.5 }}>
                {compare.status === 'loading' ? 'Checking other cards for these purchases…'
                  : compare.status === 'need_salary' ? 'Enter your monthly salary below to see what other cards would pay.'
                  : ready && sameCard ? 'Your card is already the best one we found for these purchases.'
                  : ready && missed > 0 ? `Another card would pay about ${amt(missed)} more a month on these, which is not much to chase.`
                  : ready ? 'We found no card that pays more for these purchases.'
                  : `Your ${rep.card_name} rewards these at a reduced rate, or not at all.`}
              </div>
            )}
          </div>
          <LeakyWallet miles={miles} />
        </div>
        {bigMiss && (
          <div style={{ border: '1px solid #E3EAF8', borderRadius: 14, padding: '12px 14px', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
            <Bar label="You got" value={amt(got)} width={got / (got + missed)} color="#E24B4A" />
            <Bar label="Potential" value={amt(got + missed)} width={1} color={GREEN} />
            {times >= 2 && <div style={{ fontSize: 12, fontWeight: 700, color: RED, lineHeight: 1.4 }}>Other cards pay {times} times more on these</div>}
          </div>
        )}
      </div>

      {/* 2. one small tile per kind of spend; nothing is listed until a tile is picked */}
      <div style={{ fontSize: 12, color: '#5A6A85', margin: '12px 0 8px' }}>Where it happened. Tap a box to see the purchases.</div>
      <div className="sl-grid">
        {data.list.map(g => {
          const active = open === g.label
          return (
            <button key={g.label} type="button" onClick={() => setOpen(active ? null : g.label)} aria-expanded={active}
              style={{ border: `1.5px solid ${active ? '#0E3785' : '#D6E0F5'}`, background: active ? '#EEF3FF' : 'white', borderRadius: 10, padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0, textAlign: 'left', cursor: 'pointer', font: 'inherit' }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: '#0D1828', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={g.label}>{g.label}</span>
              <span style={{ fontSize: 15, fontWeight: 800, color: '#0D1828' }}>{aed(g.spend)}</span>
              <span style={{ alignSelf: 'flex-start', fontSize: 10, fontWeight: 700, borderRadius: 20, padding: '2px 8px', background: RED_BG, color: RED }}>
                {gainOf(g) >= 1 ? `missed ${amt(gainOf(g))}` : g.noReward ? 'earns nothing' : sameUnit ? `got ${units(rep, g.reward)}` : 'earns little'}
              </span>
            </button>
          )
        })}
      </div>

      {/* 3. the picked tile's purchases */}
      {shown && (
        <div style={{ marginTop: 10, border: '1px solid #D6E0F5', borderRadius: 12, padding: '10px 14px', background: '#FBFCFF' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 6, marginBottom: 4 }}>
            <span style={{ fontSize: 14, fontWeight: 800, color: '#0D1828' }}>{shown.label} <span style={{ color: '#9DAEC8' }}>({shown.rows.length})</span></span>
            <span style={{ fontSize: 12, color: RED, fontWeight: 700 }}>{shown.noReward ? 'Earns nothing on this card' : sameUnit ? `Earns only ${rateText(rep, shown.rate)} on this card` : 'Earns little on this card'}</span>
          </div>
          {shown.rows.map(r => {
            const d = parseDate(r.raw?.transaction_date)
            return (
              <div key={r.transaction_id} style={{ display: 'grid', gridTemplateColumns: '48px minmax(0, 1fr) auto auto', gap: 10, alignItems: 'baseline', padding: '5px 0', borderTop: '1px solid #EEF3FF', fontSize: 12 }}>
                <span style={{ color: '#9DAEC8' }}>{d ? fmtDay(d) : ''}</span>
                <span style={{ color: '#0D1828', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.raw ? merchantOf(r.raw) : r.category_label ?? prettify(r.category)}</span>
                <b style={{ color: '#0D1828', textAlign: 'right' }}>AED {aed2(r.amount_aed)}</b>
                <span style={{ color: '#5A6A85', textAlign: 'right' }}>{sameUnit ? `got ${units(rep, r.reward)}` : ''}</span>
              </div>
            )
          })}
        </div>
      )}

      {/* 4. next step */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 12 }}>
        {bigMiss && (
          <span style={{ flex: '1 1 240px', fontSize: 11, color: '#9DAEC8', lineHeight: 1.5 }}>
            Potential is what the best card, or set of up to three, that we found for your salary pays on these purchases
            {ready && ready.best.total_fee_aed > 0 ? `, before card fees of AED ${Math.round(ready.best.total_fee_aed).toLocaleString('en-AE')} a year` : ''}.
          </span>
        )}
        {!sameCard && <button type="button" onClick={findCards} disabled={!onFindCards || finding}
          style={{ marginLeft: 'auto', background: 'white', color: '#0E3785', border: '1.5px solid #0E3785', borderRadius: 10, padding: '9px 14px', fontSize: 13, fontWeight: 700, cursor: finding ? 'default' : 'pointer', whiteSpace: 'nowrap' }}>
          {finding ? 'Finding cards…' : 'Find me a better card for these ›'}
        </button>}
      </div>
    </section>
  )
}

/** A startled wallet with rewards flying out of it: paper planes on a miles card, coins on a cashback card. Decorative. */
function LeakyWallet({ miles }: { miles: boolean }) {
  const flying = [{ x: 118, y: 46, d: '0s' }, { x: 142, y: 24, d: '0.8s' }, { x: 100, y: 16, d: '1.6s' }]
  return (
    <svg aria-hidden viewBox="0 0 170 130" style={{ width: 170, maxWidth: '100%', height: 'auto', flexShrink: 0, margin: '0 auto' }}>
      {flying.map(f => (
        <g key={f.d} transform={`translate(${f.x} ${f.y})`}>
          <g className="sl-fly" style={{ animationDelay: f.d }}>
            {miles ? (
              <>
                <path d="M-13 3 L15 -9 L2 13 L-1 5 Z" fill="#0E3785" />
                <path d="M-1 5 L15 -9 L-4 8 Z" fill="#6E8FD6" />
              </>
            ) : (
              <>
                <circle r="12" fill="#F4B942" stroke="#B7791F" strokeWidth="2" />
                <text y="3" textAnchor="middle" fontSize="8" fontWeight="800" fill="#7A4E00">AED</text>
              </>
            )}
            <path d="M-20 12 L-13 8 M-17 19 L-10 14" stroke="#E2857F" strokeWidth="2.5" strokeLinecap="round" fill="none" />
          </g>
        </g>
      ))}
      <g className="sl-bob">
        <rect x="24" y="48" width="88" height="16" rx="6" fill="#082666" />
        <rect x="14" y="56" width="100" height="62" rx="14" fill="#0E3785" />
        <rect x="90" y="76" width="30" height="24" rx="8" fill="#2F5BB7" />
        <circle cx="101" cy="88" r="4" fill="#F4B942" />
        <circle cx="39" cy="80" r="9" fill="white" /><circle cx="66" cy="80" r="9" fill="white" />
        <circle cx="42" cy="78" r="4" fill="#0D1828" /><circle cx="69" cy="78" r="4" fill="#0D1828" />
        <path d="M31 66 L45 63 M60 63 L74 66" stroke="white" strokeWidth="3" strokeLinecap="round" />
        <ellipse cx="53" cy="101" rx="8" ry="10" fill="#0D1828" />
        <ellipse cx="53" cy="106" rx="4.5" ry="3.5" fill="#E2657A" />
        <path d="M14 66 C8 74 6 80 10 83 C15 86 19 80 14 66 Z" fill="#7FC4F5" />
      </g>
      <ellipse cx="64" cy="124" rx="46" ry="4" fill="#0D1828" opacity="0.08" />
    </svg>
  )
}

function Title() {
  return <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: '#0D1828' }}>Could these purchases have earned more?</h3>
}

function Bar({ label, value, width, color }: { label: string; value: string; width: number; color: string }) {
  return (
    <div style={{ marginBottom: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 13, color: '#0D1828' }}><span>{label}</span><b>{value}</b></div>
      <div style={{ height: 10, borderRadius: 5, background: '#EEF3FF', marginTop: 4 }}>
        <div style={{ height: 10, borderRadius: 5, background: color, width: `${Math.max(2, Math.min(100, width * 100))}%` }} />
      </div>
    </div>
  )
}
