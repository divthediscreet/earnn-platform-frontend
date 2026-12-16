'use client'

// Two horizontal bar charts side by side (spend by category, spend by merchant) sharing ONE expandable detail panel.
// Both sides show at most 8 bars: the biggest names plus "Others" for everything else, so each chart adds up to all spend.
// Unmapped purchases are always inside Others. Instalment/EMI rows are never a merchant.

import { useState } from 'react'
import { aed, aed2, codeOf, debitOf, fmtDay, groupFor, isForeign, isInstalment, isMapped, merchantOf, parseDate, prettify, OTHER_GROUP, INSTALMENT_GROUP, type Txn } from './statement-utils'

/** One bar of Top categories as the backend decided it: group, name, amount, and the granular categories inside. */
export type TopCategory = { key: string; label: string; amount_aed: number; count: number; granular: { code: string; label: string; amount_aed: number }[]; folded?: { label: string; amount_aed: number }[] }
const PALETTE = ['#0E3785', '#2E7D5B', '#D9822B', '#7B4FB5', '#C2477A', '#1C9AA6', '#B8860B']

type Bar = { key: string; label: string; amount: number; color: string; icon?: string; folded?: { label: string; amount: number }[] }

const CAT_ACCENT = '#0E3785'
const MER_ACCENT = '#8B2E2E'
const MAX_BARS = 8

function Bars({ bars, total, max, selected, onSelect, accent }: { bars: Bar[]; total: number; max: number; selected: string | null; onSelect: (k: string) => void; accent: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      {bars.map(b => {
        const on = selected === b.key
        return (
          <button key={b.key} type="button" onClick={() => onSelect(b.key)} aria-pressed={on}
            title={`${b.label}: ${aed(b.amount)} (${Math.round((b.amount / total) * 100)}%)`}
            style={{ display: 'grid', gridTemplateColumns: 'minmax(96px, 42%) 1fr auto', alignItems: 'center', gap: 10, padding: '7px 8px', border: 'none', borderRadius: 8, cursor: 'pointer', textAlign: 'left',
              background: on ? `${accent}12` : 'transparent', opacity: selected && !on ? 0.55 : 1, transition: 'all .15s' }}>
            <span style={{ fontSize: 13, fontWeight: on ? 800 : 600, color: '#0D1828', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b.icon ? `${b.icon} ` : ''}{b.label}</span>
            <span style={{ height: 12, borderRadius: 6, background: '#EEF3FF', overflow: 'hidden' }}>
              <span style={{ display: 'block', height: '100%', width: `${Math.max(2, (b.amount / max) * 100)}%`, background: b.color, borderRadius: 6 }} />
            </span>
            <span style={{ fontSize: 13, fontWeight: 700, color: '#0D1828', whiteSpace: 'nowrap', textAlign: 'right', minWidth: 74 }}>{aed(b.amount)}</span>
          </button>
        )
      })}
    </div>
  )
}

function TxnTable({ rows, accent, showMerchant, onOpenPlan }: { rows: Txn[]; accent: string; showMerchant: boolean; onOpenPlan?: (ref: string) => boolean }) {
  const [limit, setLimit] = useState(10)
  const th: React.CSSProperties = { padding: '8px 10px', textAlign: 'left', fontSize: 10, fontWeight: 700, color: '#5A6A85', textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap', borderBottom: '1px solid #D6E0F5' }
  return (
    <div>
      <div style={{ overflowX: 'auto', border: '1px solid #EEF3FF', borderRadius: 10 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
          <thead><tr style={{ background: '#F8FAFF' }}>
            <th style={th}>Date</th>{showMerchant && <th style={th}>Merchant</th>}<th style={th}>Description on statement</th><th style={th}>Category</th><th style={{ ...th, textAlign: 'right' }}>Amount (AED)</th>
          </tr></thead>
          <tbody>
            {rows.slice(0, limit).map((t, i) => {
              const d = parseDate(t.transaction_date)
              const openPlan = t.plan_ref && onOpenPlan ? () => onOpenPlan(t.plan_ref!) : undefined
              return (
                <tr key={i} onClick={openPlan} title={openPlan ? 'See this instalment plan' : undefined}
                  style={{ background: i % 2 ? '#FAFBFF' : 'white', cursor: openPlan ? 'pointer' : undefined }}>
                  <td style={{ padding: '8px 10px', color: '#5A6A85', whiteSpace: 'nowrap' }}>{d ? fmtDay(d) : '—'}</td>
                  {showMerchant && <td style={{ padding: '8px 10px', color: '#0D1828', fontWeight: 600, maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={t.description_raw}>{merchantOf(t)}</td>}
                  <td style={{ padding: '8px 10px', color: '#0D1828', minWidth: 220, maxWidth: 420, overflowWrap: 'anywhere', lineHeight: 1.4 }}>{t.description_raw || '—'}{t.is_installment ? <span style={{ marginLeft: 6, fontSize: 10, fontWeight: 700, color: '#7A5B00', background: '#FFF8E6', borderRadius: 4, padding: '1px 5px' }}>Instalment</span> : null}
                    {openPlan ? <span style={{ marginLeft: 6, fontSize: 11, fontWeight: 700, color: '#8B6BD6', whiteSpace: 'nowrap' }}>Plan details ›</span> : null}
                    {isForeign(t) && (
                      <div style={{ marginTop: 3, fontSize: 11, color: '#0E3785', background: '#EEF3FF', borderRadius: 4, padding: '2px 7px', display: 'inline-block' }}>
                        Transaction in foreign currency: <b>{t.currency_original} {t.amount_original_currency != null ? aed2(Number(t.amount_original_currency)) : ''}</b>
                      </div>
                    )}
                  </td>
                  <td style={{ padding: '8px 10px' }}><span style={{ background: '#EEF3FF', color: CAT_ACCENT, borderRadius: 4, padding: '2px 7px', fontWeight: 600, fontSize: 11, whiteSpace: 'nowrap' }}>{isInstalment(t) ? 'Instalment' : prettify(codeOf(t) === 'unknown' ? 'unmapped' : codeOf(t))}</span></td>
                  <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 700, color: accent, whiteSpace: 'nowrap' }}>{aed2(debitOf(t))}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {rows.length > limit && (
        <button type="button" onClick={() => setLimit(l => l + 25)} style={{ marginTop: 8, background: 'none', border: 'none', color: accent, fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>Show more ({rows.length - limit} left)</button>
      )}
    </div>
  )
}

/** Instalments are their own category; unmapped spend has no category of its own and goes to "Others". */
const groupOfTxn = (t: Txn) => isInstalment(t) ? INSTALMENT_GROUP : codeOf(t) === 'unknown' ? OTHER_GROUP : groupFor(codeOf(t))

export function SpendBars({ debits, total, onOpenPlan, categories }: { debits: Txn[]; total: number; onOpenPlan?: (ref: string) => boolean; categories?: TopCategory[] | null }) {
  const fromBackend = !!categories && categories.length > 0
  const [sel, setSel] = useState<{ kind: 'cat' | 'mer'; key: string } | null>(null)
  const [catFilter, setCatFilter] = useState('all')
  const toggle = (kind: 'cat' | 'mer') => (key: string) => { setCatFilter('all'); setSel(s => (s && s.kind === kind && s.key === key ? null : { kind, key })) }

  // category groups, biggest first. Unmapped spend is never a bar of its own: it always lands in "Others".
  const gMap = new Map<string, { meta: typeof OTHER_GROUP; amount: number }>()
  for (const t of debits) { const g = groupOfTxn(t); const c = gMap.get(g.key) ?? { meta: g, amount: 0 }; c.amount += debitOf(t); gMap.set(g.key, c) }
  const named = [...gMap.values()].filter(g => g.meta.key !== OTHER_GROUP.key).sort((a, b) => b.amount - a.amount)
  const unmapped = gMap.get(OTHER_GROUP.key)?.amount ?? 0

  // merchants that can be named (mapped purchases, instalments excluded), biggest first
  const nameable = (t: Txn) => !isInstalment(t) && isMapped(t)
  const mMap = new Map<string, number>()
  for (const t of debits) if (nameable(t)) mMap.set(merchantOf(t), (mMap.get(merchantOf(t)) ?? 0) + debitOf(t))
  const merchants = [...mMap.entries()].sort((a, b) => b[1] - a[1])

  const slots = named.length + (unmapped > 0 ? 1 : 0)
  const toBar = (g: (typeof named)[number]): Bar => ({ key: g.meta.key, label: g.meta.label, amount: g.amount, color: g.meta.color, icon: g.meta.icon })
  let catBars: Bar[]
  if (slots > MAX_BARS) {
    const keep = named.slice(0, MAX_BARS - 1).map(toBar), tail = named.slice(MAX_BARS - 1)
    const folded = [...tail.map(g => ({ label: g.meta.label, amount: g.amount })), ...(unmapped > 0 ? [{ label: 'Uncategorised', amount: unmapped }] : [])]
    catBars = [...keep, { key: '__other', label: 'Others', icon: '🗂️', amount: folded.reduce((s, f) => s + f.amount, 0), color: '#9AA6BA', folded }]
  } else {
    catBars = named.map(toBar)
    if (unmapped > 0) catBars.push({ key: '__other', label: 'Others', icon: '🗂️', amount: unmapped, color: '#9AA6BA', folded: [{ label: 'Uncategorised', amount: unmapped }] })
  }
  if (fromBackend) {   // the backend decided the groups, their names and the order: only draw them
    catBars = categories!.map((c, i) => c.key === 'other_remaining'
      ? { key: '__other', label: c.label, icon: '🗂️', amount: c.amount_aed, color: '#9AA6BA', folded: (c.folded ?? []).map(f => ({ label: f.label, amount: f.amount_aed })) }
      : { key: c.key, label: c.label, icon: c.key === 'instalments' ? '🧾' : undefined, amount: c.amount_aed, color: c.key === 'instalments' ? '#6B7A99' : PALETTE[i % PALETTE.length] })
  }
  const merNamed: Bar[] = merchants.slice(0, MAX_BARS - 1).map(([name, amount]) => ({ key: name, label: name, amount, color: MER_ACCENT }))
  const merRest = total - merNamed.reduce((s, b) => s + b.amount, 0)
  const merBars: Bar[] = merRest >= 0.5 ? [...merNamed, { key: '__other', label: 'Others', icon: '🗂️', amount: merRest, color: '#9AA6BA' }] : merNamed
  const namedMerchants = new Set(merNamed.map(b => b.key))

  const catCoverage = catBars.filter(b => b.key !== '__other').reduce((s, b) => s + b.amount, 0) / total
  const merCoverage = merNamed.reduce((s, b) => s + b.amount, 0) / total
  const catMax = Math.max(...catBars.map(b => b.amount)), merMax = Math.max(...merBars.map(b => b.amount))

  const catSel = sel?.kind === 'cat' ? catBars.find(b => b.key === sel.key) : undefined
  const merSel = sel?.kind === 'mer' ? merBars.find(b => b.key === sel.key) : undefined
  const active = catSel ?? merSel
  const accent = sel?.kind === 'mer' ? MER_ACCENT : CAT_ACCENT

  let rows: Txn[] = []
  let subCats: { code: string; amount: number; label?: string }[] = []
  if (fromBackend && catSel) {
    const mine = catSel.key === '__other' ? 'other_remaining' : catSel.key
    const inBar = debits.filter(t => t.top_category_key === mine)
    if (mine !== 'other_remaining') subCats = (categories!.find(c => c.key === mine)?.granular ?? []).map(g => ({ code: g.code, amount: g.amount_aed, label: g.label }))
    rows = inBar.filter(t => catFilter === 'all' || codeOf(t) === catFilter)
  } else if (catSel && catSel.key !== '__other') {
    const inGroup = debits.filter(t => groupOfTxn(t).key === catSel.key)
    const cm = new Map<string, number>()
    inGroup.forEach(t => cm.set(codeOf(t), (cm.get(codeOf(t)) ?? 0) + debitOf(t)))
    subCats = [...cm.entries()].map(([code, amount]) => ({ code, amount })).sort((a, b) => b.amount - a.amount)
    rows = inGroup.filter(t => catFilter === 'all' || codeOf(t) === catFilter)
  } else if (catSel) {
    const shown = new Set(catBars.filter(b => b.key !== '__other').map(b => b.key))
    rows = debits.filter(t => !shown.has(groupOfTxn(t).key))
  } else if (merSel) {
    rows = debits.filter(t => merSel.key === '__other'
      ? !(nameable(t) && namedMerchants.has(merchantOf(t)))
      : nameable(t) && merchantOf(t) === merSel.key)
  }
  rows = [...rows].sort((a, b) => debitOf(b) - debitOf(a))
  const rowsTotal = rows.reduce((s, t) => s + debitOf(t), 0)

  const panel = (kind: 'cat' | 'mer', title: string, hint: string, bars: Bar[], max: number, accentC: string, note: string) => {
    const mine = sel?.kind === kind
    return (
      <div style={{ flex: 1, minWidth: 0, background: 'white', borderRadius: 16, padding: 'clamp(14px, 3vw, 20px)', borderStyle: 'solid', borderWidth: '4px 1.5px 1.5px',
        borderColor: `${accentC} ${mine ? accentC : '#D6E0F5'} ${mine ? accentC : '#D6E0F5'}`, boxShadow: mine ? `0 6px 22px ${accentC}22` : 'none', transition: 'all .2s' }}>
        <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: accentC }}>{title}</h3>
        <div style={{ fontSize: 12, color: '#5A6A85', margin: '2px 0 12px' }}>{hint}</div>
        <Bars bars={bars} total={total} max={max} selected={mine ? sel!.key : null} onSelect={toggle(kind)} accent={accentC} />
        <div style={{ marginTop: 12, fontSize: 12, color: '#5A6A85', background: '#F8FAFF', borderRadius: 8, padding: '8px 10px' }}>{note}</div>
      </div>
    )
  }

  return (
    <div style={{ marginBottom: 16 }}>
      <style>{`.sb-row { display: flex; gap: 16px; } @media (max-width: 720px) { .sb-row { flex-direction: column; } }`}</style>
      <div className="sb-row">
        {panel('cat', 'Top categories', `Where your money went · top ${catBars.filter(b => b.key !== '__other').length}${catBars.some(b => b.key === '__other') ? ' + others' : ''}`, catBars, catMax, CAT_ACCENT,
          catBars.some(b => b.key === '__other') ? `Top categories shown cover ${Math.round(catCoverage * 100)}% of spend, the rest is in ${fromBackend ? 'Other Remaining' : 'Others'}.` : 'All your categories are shown.')}
        {panel('mer', 'Top merchants', `Where you shop most · top ${merNamed.length}${merBars.length > merNamed.length ? ' + others' : ''}`, merBars, merMax, MER_ACCENT,
          `Top merchants shown cover ${Math.round(merCoverage * 100)}% of your spend.`)}
      </div>

      {!active ? (
        <div style={{ textAlign: 'center', fontSize: 12, color: '#9DAEC8', padding: '10px 0 0' }}>Tap a bar to see the transactions behind it</div>
      ) : (
        <div style={{ position: 'relative', marginTop: 14 }}>
          <div aria-hidden style={{ position: 'absolute', top: -9, left: sel!.kind === 'cat' ? '25%' : '75%', width: 16, height: 16, background: 'white', borderLeft: `2px solid ${accent}`, borderTop: `2px solid ${accent}`, transform: 'translateX(-50%) rotate(45deg)' }} />
          <div style={{ background: 'white', border: `2px solid ${accent}`, borderRadius: 16, padding: 'clamp(14px, 3vw, 22px)', boxShadow: `0 8px 28px ${accent}1F` }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 14 }}>
              <div style={{ minWidth: 0 }}>
                <span style={{ display: 'inline-block', fontSize: 10, fontWeight: 800, letterSpacing: '0.08em', color: 'white', background: accent, borderRadius: 4, padding: '2px 8px', marginBottom: 6 }}>{sel!.kind === 'cat' ? 'CATEGORY' : 'MERCHANT'}</span>
                <div style={{ fontSize: 20, fontWeight: 800, color: '#0D1828' }}>{active.icon ? `${active.icon} ` : ''}{active.label}</div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 24, fontWeight: 800, color: accent }}>{aed(active.amount)}</div>
                <div style={{ fontSize: 12, color: '#5A6A85' }}>{Math.round((active.amount / total) * 100)}% of spend · {rows.length} purchase{rows.length === 1 ? '' : 's'}</div>
              </div>
            </div>

            {active.key === '__other' && sel!.kind === 'cat' && (
              <div style={{ marginBottom: 14 }}>
                <div style={{ fontSize: 12, color: '#5A6A85', marginBottom: 8 }}>Everything outside the top categories:</div>
                {active.folded!.map(f => (
                  <div key={f.label} style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 0', borderBottom: '1px solid #EEF3FF', fontSize: 13 }}>
                    <span style={{ color: '#0D1828' }}>{f.label}</span><b style={{ color: accent }}>{aed(f.amount)} <span style={{ color: '#9DAEC8', fontWeight: 500 }}>· {((f.amount / total) * 100).toFixed(1)}%</span></b>
                  </div>
                ))}
              </div>
            )}
              <>
                {sel!.kind === 'cat' && subCats.length > 1 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                    {[{ code: 'all', amount: active.amount }, ...subCats].map(c => (
                      <button key={c.code} type="button" onClick={() => setCatFilter(c.code)}
                        style={{ padding: '5px 11px', borderRadius: 20, fontSize: 12, fontWeight: 600, cursor: 'pointer', border: `1.5px solid ${catFilter === c.code ? accent : '#D6E0F5'}`, background: catFilter === c.code ? `${accent}14` : 'white', color: catFilter === c.code ? accent : '#5A6A85' }}>
                        {c.code === 'all' ? 'All' : c.code === 'unknown' ? 'Unmapped' : (c as { label?: string }).label ?? prettify(c.code)} <span style={{ opacity: 0.7 }}>{aed(c.amount)}</span>
                      </button>
                    ))}
                  </div>
                )}
                {sel!.kind === 'mer' && active.key !== '__other' && rows.length > 0 && (
                  <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', marginBottom: 12, fontSize: 12, color: '#5A6A85' }}>
                    <span>Average <b style={{ color: '#0D1828' }}>{aed(rowsTotal / rows.length)}</b></span>
                    <span>Largest <b style={{ color: '#0D1828' }}>{aed(debitOf(rows[0]))}</b></span>
                  </div>
                )}
                <TxnTable key={`${sel!.kind}-${active.key}`} rows={rows} accent={accent} showMerchant={sel!.kind === 'cat' || active.key === '__other'} onOpenPlan={onOpenPlan} />
              </>
          </div>
        </div>
      )}
    </div>
  )
}
