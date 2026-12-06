'use client'

// "Your money habits": behavioural read-out of a parsed statement. Every habit is one observation with one number,
// a plain-language meaning, and (where it applies) an earnn tip. Habits only appear when the signal is strong enough.

import { useMemo, useState, type ReactNode } from 'react'
import { aed, codeOf, dayKey, debitOf, fmtDay, groupFor, isInstalment, merchantOf, parseDate, type Txn } from './statement-utils'

type Habit = { key: string; icon: string; title: string; stat: string; body: string; viz?: ReactNode; tip?: string; strength: number; tone?: 'warn' | 'good' }
type Health = { label: string; value: string; note: string; tone: 'good' | 'warn' | 'bad' | 'neutral'; gauge?: number }

const NAVY = '#0E3785'
const pct = (x: number) => `${Math.round(x * 100)}%`
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0 }
const DAY = 86400000

/** Segmented bar with labels underneath. */
function Segments({ parts }: { parts: { label: string; share: number; color: string; note?: string }[] }) {
  return (
    <div>
      <div style={{ display: 'flex', height: 8, borderRadius: 4, overflow: 'hidden', background: '#EEF3FF', gap: 2 }}>
        {parts.map(p => <div key={p.label} title={`${p.label}: ${pct(p.share)}`} style={{ width: `${Math.max(p.share * 100, 0)}%`, background: p.color }} />)}
      </div>
      <div style={{ display: 'flex', gap: 10, marginTop: 6, flexWrap: 'wrap' }}>
        {parts.map(p => (
          <span key={p.label} style={{ fontSize: 11, color: '#5A6A85' }}>
            <i style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: p.color, marginRight: 4 }} />
            {p.label} <b style={{ color: '#0D1828' }}>{pct(p.share)}</b>{p.note ? <span style={{ color: '#9DAEC8' }}> {p.note}</span> : null}
          </span>
        ))}
      </div>
    </div>
  )
}

export function computeHabits(txns: Txn[], header: Record<string, any>, start: Date | null, end: Date | null) {
  const debits = txns.filter(t => debitOf(t) > 0)
  const total = debits.reduce((s, t) => s + debitOf(t), 0)
  if (debits.length < 6 || total <= 0) return null

  const habits: Habit[] = []

  // calendar of the statement window
  const dates = debits.map(t => parseDate(t.transaction_date)).filter((d): d is Date => !!d)
  const s0 = start ?? (dates.length ? new Date(Math.min(...dates.map(d => d.getTime()))) : null)
  const e0 = end ?? (dates.length ? new Date(Math.max(...dates.map(d => d.getTime()))) : null)
  const spanDays = s0 && e0 ? Math.max(1, Math.round((e0.getTime() - s0.getTime()) / DAY) + 1) : 0
  const calendar: Date[] = []
  if (s0 && spanDays > 0 && spanDays <= 62) for (let i = 0; i < spanDays; i++) calendar.push(new Date(s0.getFullYear(), s0.getMonth(), s0.getDate() + i))

  // group shares (by amount)
  const groupAmt = new Map<string, number>()
  for (const t of debits) groupAmt.set(groupFor(codeOf(t)).key, (groupAmt.get(groupFor(codeOf(t)).key) ?? 0) + debitOf(t))
  const gShare = (k: string) => (groupAmt.get(k) ?? 0) / total

  // ---- timing ----
  let thirds: [number, number, number] | null = null
  let weekShares: { mon_thu: number; fri: number; sat_sun: number } | null = null
  if (dates.length >= 6) {
    const t3: [number, number, number] = [0, 0, 0]
    const w = { mon_thu: 0, fri: 0, sat_sun: 0 }
    for (const t of debits) {
      const d = parseDate(t.transaction_date)
      if (!d) continue
      const a = debitOf(t)
      t3[d.getDate() <= 10 ? 0 : d.getDate() <= 20 ? 1 : 2] += a
      const wd = d.getDay()
      if (wd === 5) w.fri += a; else if (wd === 6 || wd === 0) w.sat_sun += a; else w.mon_thu += a
    }
    const sum3 = t3[0] + t3[1] + t3[2]
    if (sum3 > 0) {
      thirds = [t3[0] / sum3, t3[1] / sum3, t3[2] / sum3]
      weekShares = { mon_thu: w.mon_thu / sum3, fri: w.fri / sum3, sat_sun: w.sat_sun / sum3 }
    }
  }

  let payday = { front: false, share: 0 }
  if (thirds && calendar.length >= 20) {
    const dayShare: [number, number, number] = [0, 0, 0]
    for (const d of calendar) dayShare[d.getDate() <= 10 ? 0 : d.getDate() <= 20 ? 1 : 2] += 1 / calendar.length
    const ratio = thirds.map((s, i) => (dayShare[i] > 0.05 ? s / dayShare[i] : 1))
    const parts = [
      { label: 'Days 1–10', share: thirds[0], color: NAVY },
      { label: 'Days 11–20', share: thirds[1], color: '#6F93D6' },
      { label: 'Days 21–end', share: thirds[2], color: '#BFD0F0' },
    ]
    payday = { front: ratio[0] >= 1.4 && thirds[0] >= 0.45, share: thirds[0] }
    const hot = ratio.indexOf(Math.max(...ratio))
    if (ratio[hot] >= 1.3 && thirds[hot] >= 0.4) {
      habits.push({
        key: 'payday', icon: '💸',
        title: hot === 0 ? 'You spend early in the month' : hot === 2 ? 'You spend late in the month' : 'You spend mid-month',
        stat: pct(thirds[hot]),
        body: hot === 0
          ? `of your spend happens in the first 10 days of the month, a pattern that often follows payday. The rest of the month runs much lighter.`
          : `of your spend lands in ${hot === 2 ? 'the last third' : 'the middle'} of the month, more than the calendar alone would suggest.`,
        viz: <Segments parts={parts} />,
        tip: hot === 0 ? 'Bonus-category caps reset monthly, so a card with generous early-month caps suits you.' : undefined,
        strength: Math.min(1, (ratio[hot] - 1) / 1.2 + 0.25),
      })
    }
  }

  if (weekShares) {
    const { mon_thu, fri, sat_sun } = weekShares
    const weekend = sat_sun
    if (weekend >= 0.4 || fri >= 0.22 || weekend <= 0.15) {
      const heavy = weekend >= 0.4
      const light = weekend <= 0.15
      habits.push({
        key: 'week', icon: heavy ? '🎉' : light ? '💼' : '🥂',
        title: heavy ? 'Your weekends are expensive' : light ? 'You spend on weekdays' : 'Fridays are your big day',
        stat: pct(heavy || light ? weekend : fri),
        body: heavy
          ? `of your spend falls on Saturday and Sunday. An evenly spread week would put it near 29%.`
          : light
            ? `of your spend happens on Sat–Sun, so your spending follows the work week, not weekend plans.`
            : `of your spend lands on Fridays alone, the brunch-and-plans day. An even week would put it near 14%.`,
        viz: <Segments parts={[
          { label: 'Mon–Thu', share: mon_thu, color: '#BFD0F0' },
          { label: 'Friday', share: fri, color: '#6F93D6' },
          { label: 'Sat–Sun', share: sat_sun, color: NAVY },
        ]} />,
        tip: heavy && gShare('dining') >= 0.15 ? 'Weekend spend is mostly dining, so a card with strong restaurant rewards pays off most.' : undefined,
        strength: heavy ? Math.min(1, weekend + 0.1) : light ? 0.45 : Math.min(1, fri * 2),
      })
    }
  }

  // ---- ticket size ----
  const MICRO = 30
  const micro = debits.filter(t => debitOf(t) < MICRO)
  const microSum = micro.reduce((s, t) => s + debitOf(t), 0)
  if (micro.length >= 8 && micro.length / debits.length >= 0.2) {
    const topMicro = new Map<string, number>()
    micro.forEach(t => topMicro.set(merchantOf(t), (topMicro.get(merchantOf(t)) ?? 0) + 1))
    const [tm, tc] = [...topMicro.entries()].sort((a, b) => b[1] - a[1])[0]
    habits.push({
      key: 'micro', icon: '☕', title: 'Small swipes add up', stat: aed(microSum),
      body: `across ${micro.length} purchases under AED ${MICRO}, ${pct(micro.length / debits.length)} of all your swipes. Most often at ${tm}${tc > 2 ? ` (${tc}×)` : ''}. Each feels like nothing, together they are ${pct(microSum / total)} of your month.`,
      tip: 'Small purchases rarely hit a reward cap, so a flat-rate card often beats a category-bonus card here.',
      strength: Math.min(1, micro.length / debits.length + 0.2),
    })
  }

  const sorted = debits.map(debitOf).sort((a, b) => a - b)
  const median = sorted[Math.floor(sorted.length / 2)]
  const top3 = sorted.slice(-3).reduce((a, b) => a + b, 0)
  const bigTicket = debits.length >= 6 && top3 / total >= 0.4

  // ---- concentration ----
  const mer = new Map<string, number>()
  debits.filter(t => !isInstalment(t)).forEach(t => mer.set(merchantOf(t), (mer.get(merchantOf(t)) ?? 0) + debitOf(t)))
  const merSorted = [...mer.entries()].sort((a, b) => b[1] - a[1])
  if (merSorted.length >= 6) {
    const top5 = merSorted.slice(0, 5)
    const share = top5.reduce((s, m) => s + m[1], 0) / total
    if (share >= 0.45) {
      habits.push({
        key: 'concentration', icon: '🎯', title: 'A few places get most of your money', stat: pct(share),
        body: `of your spend goes to just 5 merchants out of ${merSorted.length}. ${bigTicket ? `Three large purchases alone make up ${pct(top3 / total)}. ` : ''}Your typical purchase is ${aed(median)}.`,
        viz: (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {top5.map(([n, a]) => (
              <div key={n} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11, color: '#5A6A85' }}>
                <span style={{ width: 92, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{n}</span>
                <span style={{ flex: 1, height: 6, background: '#EEF3FF', borderRadius: 3 }}><span style={{ display: 'block', height: '100%', width: `${(a / top5[0][1]) * 100}%`, background: '#8B2E2E', borderRadius: 3 }} /></span>
                <b style={{ color: '#0D1828', width: 34, textAlign: 'right' }}>{pct(a / total)}</b>
              </div>
            ))}
          </div>
        ),
        tip: 'With spend this concentrated, a card tied to your top merchant can out-earn a generic one.',
        strength: Math.min(1, share),
      })
    }
  }

  // ---- convenience: delivery vs eating out ----
  const delivery = debits.filter(t => /delivery/.test(codeOf(t)))
  const dineOut = debits.filter(t => /qsr|restaurant|cafe|coffee|dining|catering/.test(codeOf(t)) && !/delivery/.test(codeOf(t)))
  if (delivery.length >= 4) {
    const dSum = delivery.reduce((s, t) => s + debitOf(t), 0)
    habits.push({
      key: 'delivery', icon: '🛵', title: 'Food delivery is a habit', stat: `${delivery.length} orders`,
      body: `worth ${aed(dSum)}, about ${aed(dSum / delivery.length)} per order${dineOut.length ? `, versus ${dineOut.length} meals eaten out` : ''}. That is ${pct(dSum / total)} of your whole month.`,
      tip: 'Delivery apps often have their own card offers, worth checking when you compare cards.',
      strength: Math.min(1, delivery.length / 12 + 0.2),
    })
  }

  // ---- loyalty (one brand dominating a category group) ----
  let loyal: { name: string; share: number; label: string; n: number } | null = null
  for (const g of ['groceries', 'dining', 'shopping']) {
    const rows = debits.filter(t => groupFor(codeOf(t)).key === g)
    if (rows.length < 5) continue
    const m = new Map<string, { a: number; n: number }>()
    rows.forEach(t => { const c = m.get(merchantOf(t)) ?? { a: 0, n: 0 }; c.a += debitOf(t); c.n += 1; m.set(merchantOf(t), c) })
    const gTotal = rows.reduce((s, t) => s + debitOf(t), 0)
    const [name, v] = [...m.entries()].sort((a, b) => b[1].a - a[1].a)[0]
    const share = v.a / gTotal
    if (v.n >= 4 && share >= 0.55 && (!loyal || share > loyal.share)) loyal = { name, share, label: groupFor(g === 'transport' ? 'fuel' : g === 'groceries' ? 'grocery' : g === 'dining' ? 'qsr' : 'retail').label, n: v.n }
  }
  if (loyal) {
    habits.push({
      key: 'loyal', icon: '🤝', title: `You are loyal to ${loyal.name}`, stat: pct(loyal.share),
      body: `of your ${loyal.label.toLowerCase()} spend goes to ${loyal.name} (${loyal.n} visits). Loyal shoppers gain most from a card that rewards that brand directly.`,
      tip: `Look for cards with a ${loyal.name} bonus or co-brand offer.`,
      strength: Math.min(1, loyal.share),
    })
  }

  // ---- possible double charges ----
  const dupPairs: { name: string; amount: number; when: string }[] = []
  const seen = new Map<string, Txn[]>()
  debits.filter(t => debitOf(t) >= 15).forEach(t => { const k = `${merchantOf(t)}|${debitOf(t)}`; seen.set(k, [...(seen.get(k) ?? []), t]) })
  for (const [, list] of seen) {
    if (list.length < 2) continue
    const ds = list.map(t => parseDate(t.transaction_date)).filter((d): d is Date => !!d).sort((a, b) => a.getTime() - b.getTime())
    for (let i = 1; i < ds.length; i++) {
      if ((ds[i].getTime() - ds[i - 1].getTime()) / DAY <= 2) { dupPairs.push({ name: merchantOf(list[0]), amount: debitOf(list[0]), when: fmtDay(ds[i]) }); break }
    }
  }
  if (dupPairs.length > 0) {
    const d = dupPairs.sort((a, b) => b.amount - a.amount)[0]
    habits.push({
      key: 'dupes', icon: '🔍', title: 'Possible double charge', stat: aed(d.amount),
      body: `${d.name} charged the same amount twice within two days (around ${d.when}).${dupPairs.length > 1 ? ` We found ${dupPairs.length} cases like this.` : ''} It may be two real purchases, but it is worth checking.`,
      tone: 'warn', strength: 0.85,
    })
  }

  // ---- activity rhythm ----
  if (calendar.length >= 14) {
    const active = new Set(dates.map(dayKey))
    let streak = 0, best = 0
    calendar.forEach(d => { if (active.has(dayKey(d))) streak = 0; else { streak++; best = Math.max(best, streak) } })
    const activeDays = calendar.filter(d => active.has(dayKey(d))).length
    const rate = activeDays / calendar.length
    habits.push({
      key: 'activity', icon: '📆', title: rate >= 0.75 ? 'You swipe almost every day' : rate <= 0.4 ? 'You spend in bursts' : 'Your spending is steady',
      stat: `${activeDays} of ${calendar.length} days`,
      body: `had at least one purchase. ${best >= 3 ? `Your longest quiet stretch was ${best} days.` : 'You rarely go more than a couple of days without spending.'}`,
      viz: (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 2 }}>
          {calendar.map((d, i) => <span key={i} title={`${fmtDay(d)}: ${active.has(dayKey(d)) ? 'spent' : 'no spend'}`} style={{ width: 8, height: 8, borderRadius: 2, background: active.has(dayKey(d)) ? NAVY : '#E3EAF8' }} />)}
        </div>
      ),
      tip: rate >= 0.75 ? 'Daily spenders benefit from steady everyday earn rates over big sign-up offers.' : undefined,
      strength: rate >= 0.75 || rate <= 0.4 ? 0.5 : 0.3,
    })
  }

  // ---- instalments ----
  const inst = debits.filter(t => t.is_installment)
  if (inst.length > 0) {
    const iSum = inst.reduce((s, t) => s + debitOf(t), 0)
    habits.push({
      key: 'inst', icon: '🧾', title: 'Instalments are already committed', stat: aed(iSum),
      body: `of this statement (${pct(iSum / total)}) is instalment payments, so that part of next month's spend is already spoken for.`,
      strength: Math.min(1, 0.35 + iSum / total),
    })
  }

  // ---- card health (statement header) ----
  const health: Health[] = []
  const limit = num(header.total_credit_limit_aed)
  const owed = num(header.outstanding_current_balance) || num(header.total_amount_due_aed)
  if (limit > 0 && owed > 0) {
    const u = owed / limit
    health.push({ label: 'Credit limit used', value: pct(Math.min(u, 1.5)), gauge: Math.min(u, 1),
      note: u > 0.5 ? 'High. Under 30% is the usual guide for a healthy credit score.' : u > 0.3 ? 'A little above the 30% guide.' : 'Comfortably under the 30% guide.',
      tone: u > 0.5 ? 'bad' : u > 0.3 ? 'warn' : 'good' })
  }
  const prev = num(header.previous_balance_aed), paid = num(header.payment_received_credit)
  if (prev > 0) {
    const full = paid >= prev * 0.98
    health.push({ label: 'Last bill', value: full ? 'Paid in full' : paid > 0 ? 'Part paid' : 'Not paid',
      note: full ? 'No interest on purchases. This is the best habit.' : `You paid ${aed(paid)} of ${aed(prev)}. The rest carries interest.`, tone: full ? 'good' : 'bad' })
  }
  // Interest actually paid: the bank's charge less what it credited back (e.g. Wakala profit and bonus, or waived interest)
  const interestCharged = num(header.interest), rebates = num(header.interest_rebates_aed)
  const interest = header.interest_net_aed != null ? num(header.interest_net_aed) : interestCharged
  const fees = num(header.fee_and_other_charges)
  if (interestCharged > 0 && interest === 0 && fees === 0 && rebates > 0) {
    health.push({ label: 'Interest & fees', value: 'AED 0',
      note: `${aed(interestCharged)} profit was charged and ${aed(rebates)} credited back, so nothing net.`, tone: 'good' })
  } else if (interest > 0 || fees > 0) {
    health.push({ label: 'Interest & fees', value: aed(interest + fees),
      note: interest > 0 ? `Interest alone is about ${aed(interest * 12)} a year at this rate.` : 'Fees charged this statement.', tone: 'bad' })
  } else if (limit > 0) {
    health.push({ label: 'Interest & fees', value: 'AED 0', note: 'Nothing charged this statement.', tone: 'good' })
  }

  habits.sort((a, b) => b.strength - a.strength)
  return { habits, health }
}

const toneColor = { good: '#00A67E', warn: '#B8860B', bad: '#C0392B', neutral: '#5A6A85' }

export function HabitsSection({ txns, header, start, end }: { txns: Txn[]; header: Record<string, any>; start: Date | null; end: Date | null }) {
  const result = useMemo(() => computeHabits(txns, header, start, end), [txns, header, start, end])
  const [showAll, setShowAll] = useState(false)
  if (!result) return null
  const { habits, health } = result
  const shown = showAll ? habits : habits.slice(0, 3)

  return (
    <div style={{ marginBottom: 16 }}>
      <style>{`
        .sh-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
        .sh-health { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
        @media (max-width: 960px) { .sh-grid { grid-template-columns: 1fr 1fr; } }
        @media (max-width: 600px) { .sh-grid { grid-template-columns: 1fr; } .sh-health { grid-template-columns: 1fr; } }
      `}</style>
      {health.length > 0 && (
        <div className="sh-health" style={{ marginBottom: 6 }}>
          {health.map(h => (
            <div key={h.label} style={{ background: 'white', border: '1px solid #D6E0F5', borderLeft: `3px solid ${toneColor[h.tone]}`, borderRadius: 8, padding: '6px 10px', minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
                <span style={{ fontSize: 11, fontWeight: 600, color: '#5A6A85' }}>{h.label}</span>
                <span style={{ fontSize: 15, fontWeight: 800, color: toneColor[h.tone], whiteSpace: 'nowrap' }}>{h.value}</span>
              </div>
              {h.gauge !== undefined && (
                <div style={{ position: 'relative', height: 4, borderRadius: 2, background: '#EEF3FF', margin: '4px 0 3px' }}>
                  <div style={{ height: '100%', width: `${h.gauge * 100}%`, background: toneColor[h.tone], borderRadius: 2 }} />
                  <div title="30% guide" style={{ position: 'absolute', left: '30%', top: -2, bottom: -2, width: 1.5, background: '#0D1828', opacity: 0.45 }} />
                </div>
              )}
              <div style={{ fontSize: 10.5, color: '#5A6A85', lineHeight: 1.3, marginTop: h.gauge === undefined ? 2 : 0 }}>{h.note}</div>
            </div>
          ))}
        </div>
      )}

      <h3 style={{ margin: '16px 0 10px', fontSize: 18, fontWeight: 800, color: '#0D1828' }}>Your money habits</h3>

      <div className="sh-grid">
        {shown.map(h => (
          <div key={h.key} style={{ background: 'white', border: `1px solid ${h.tone === 'warn' ? '#F5DFA0' : '#D6E0F5'}`, borderRadius: 12, padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: '#0D1828' }}>
              <span aria-hidden style={{ fontSize: 15 }}>{h.icon}</span>{h.title}
            </div>
            <div style={{ fontSize: 20, fontWeight: 800, letterSpacing: '-0.3px', color: h.tone === 'warn' ? '#B8860B' : NAVY, lineHeight: 1.1 }}>{h.stat}</div>
            <div style={{ fontSize: 12, color: '#5A6A85', lineHeight: 1.4 }}>{h.body}</div>
            {h.viz && <div style={{ marginTop: 0 }}>{h.viz}</div>}
            {h.tip && (
              <div style={{ marginTop: 'auto', fontSize: 11, color: '#0E3785', background: '#EEF3FF', borderRadius: 6, padding: '5px 8px', lineHeight: 1.35 }}>
                <b>earnn tip:</b> {h.tip}
              </div>
            )}
          </div>
        ))}
      </div>
      {habits.length > 3 && (
        <button type="button" onClick={() => setShowAll(v => !v)}
          style={{ marginTop: 8, width: '100%', padding: '7px', borderRadius: 8, border: '1px solid #D6E0F5', background: 'white', color: NAVY, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
          {showAll ? 'Show fewer habits' : `Show ${habits.length - 3} more habit${habits.length - 3 === 1 ? '' : 's'}`}
        </button>
      )}
    </div>
  )
}
