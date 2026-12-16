'use client'

// Instalment plans read from the statement (statement_header.instalment_plans): a section listing every plan, and a popup
// with the full picture of one plan — what it is for, principal, monthly instalment, n of N, paid, left, total payable,
// cost of the plan and when it ends. ENBD and EI print merchant, principal and a balance under each EMI row; ADCB prints
// only the plan line, so some figures are worked out from the monthly amount (the popup says which).

import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { aed2 } from './statement-utils'

export type InstalmentPlan = {
  plan_ref: string
  source?: string                       // rows | plan_lines | plan_table
  plan_name?: string | null             // INSTALLMENT PLAN EMI, PAY ORDER, ...
  plan_kind?: string | null             // purchase_instalment | cash_financing | balance_transfer | unknown
  merchant?: string | null
  origin_date?: string | null           // when the plan started (ISO)
  instalment_amount_aed?: number | null
  billed_in_amount_due?: boolean | null   // false: the bank prints this plan outside the amount due (set by the bank's own profile)
  instalment_n?: number | null
  instalment_count?: number | null
  pending_instalments?: number | null
  principal_aed?: number | null
  total_payable_aed?: number | null
  plan_cost_aed?: number | null
  interest_free?: boolean | null
  paid_to_date_aed?: number | null
  remaining_aed?: number | null
  remaining_basis?: string | null       // printed_remaining_principal | printed_pending_total | computed
  last_instalment_month?: string | null // YYYY-MM
  earns_reward?: boolean | null
  amount_due_check?: string | null
}

const NAVY = '#0E3785'
const INST = '#8B6BD6'
const KIND_LABEL: Record<string, string> = {
  purchase_instalment: 'Purchase on instalments', cash_financing: 'Cash on instalments',
  balance_transfer: 'Balance transfer', unknown: 'Instalment plan',
}

/** A short code with no vowel (LLC, SZR, LTD, D, G): kept upper case. */
const isCode = (w: string) => /^[A-Z&]{1,4}$/.test(w) && !/[AEIOU]/.test(w)
/** "TITAN GLOBAL RETAIL LLC" -> "Titan Global Retail LLC", "PAY ORDER" -> "Pay Order". */
function tidy(text: string): string {
  return text.split(/\s+/).map(w => isCode(w) ? w : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ')
}

/** The merchant, and the payment app before a '*' ("NOQ*Mollak" -> Mollak via Noq). */
export function planTitle(p: InstalmentPlan): { title: string; via: string | null } {
  if (p.merchant) {
    const i = p.merchant.indexOf('*')
    if (i > 0 && i < p.merchant.length - 1) return { title: tidy(p.merchant.slice(i + 1).trim()), via: tidy(p.merchant.slice(0, i).trim()) }
    return { title: tidy(p.merchant), via: null }
  }
  if (p.plan_name && !/^INSTAL+MENT PLAN EMI$/i.test(p.plan_name)) return { title: tidy(p.plan_name), via: null }
  return { title: KIND_LABEL[p.plan_kind || 'unknown'] ?? 'Instalment plan', via: null }
}

const fullDate = (iso?: string | null) => {
  if (!iso) return null
  const d = new Date(`${iso}T00:00:00`)
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}
const monthName = (ym?: string | null) => {
  if (!ym) return null
  const d = new Date(`${ym}-01T00:00:00`)
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })
}
const money = (n?: number | null) => (n == null ? '—' : `AED ${aed2(Number(n))}`)

function Progress({ n, count }: { n?: number | null; count?: number | null }) {
  if (!n || !count) return null
  return (
    <span style={{ display: 'block', height: 6, borderRadius: 3, background: '#EEE8FB', overflow: 'hidden' }}>
      <span style={{ display: 'block', height: '100%', width: `${Math.min(100, (n / count) * 100)}%`, background: INST, borderRadius: 3 }} />
    </span>
  )
}

/** The label for a plan's "left" figure: what the number actually is. */
const leftLabel = (p: InstalmentPlan) => p.remaining_basis === 'printed_remaining_principal' ? 'Principal left'
  : p.remaining_basis === 'printed_pending_total' ? 'Total still pending' : 'Still to pay'

/** Every plan on the statement in a popup, opened from the Instalments tile; a plan opens its full details on top.
 *  `active` is false while a plan's details are open, so Esc closes only the top popup. */
export function InstalmentPlansModal({ plans, onOpen, onClose, active = true }: {
  plans: InstalmentPlan[]; onOpen: (p: InstalmentPlan) => void; onClose: () => void; active?: boolean
}) {
  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, active])
  if (!plans.length) return null
  const monthly = plans.reduce((s, p) => s + (Number(p.instalment_amount_aed) || 0), 0)
  const left = plans.reduce((s, p) => s + (Number(p.remaining_aed) || 0), 0)
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Instalment plans" onClick={onClose}
      style={{ position: 'fixed', inset: 0, zIndex: 1050, background: 'rgba(13,24,40,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
    <section onClick={e => e.stopPropagation()}
      style={{ width: '100%', maxWidth: 560, maxHeight: '90vh', overflowY: 'auto', background: 'white', borderRadius: 16, padding: 'clamp(16px, 4vw, 24px)', boxShadow: '0 12px 40px rgba(13,24,40,0.25)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: '#0D1828' }}>Instalment plans <span style={{ color: '#9DAEC8', fontWeight: 700 }}>({plans.length})</span></h2>
          <div style={{ fontSize: 12, color: '#5A6A85', marginTop: 2 }}>Tap a plan to see its full details.</div>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" style={{ border: 'none', background: '#EEF3FF', color: NAVY, borderRadius: 8, width: 32, height: 32, fontSize: 18, cursor: 'pointer', flexShrink: 0 }}>×</button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 14 }}>
        <div style={{ background: '#F6F2FF', borderRadius: 12, padding: '10px 14px' }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: INST, textTransform: 'uppercase', letterSpacing: '0.04em' }}>This month&apos;s EMIs</div>
          <div style={{ fontSize: 20, fontWeight: 800, color: INST }}>{money(monthly)}</div>
        </div>
        <div style={{ background: '#EEF3FF', borderRadius: 12, padding: '10px 14px' }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: NAVY, textTransform: 'uppercase', letterSpacing: '0.04em' }}>Still to pay, all plans</div>
          <div style={{ fontSize: 20, fontWeight: 800, color: '#0D1828' }}>{money(left)}</div>
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {plans.map(p => {
          const { title, via } = planTitle(p)
          return (
            <button key={p.plan_ref} type="button" onClick={() => onOpen(p)} className="sd-grp"
              style={{ display: 'flex', flexDirection: 'column', gap: 10, textAlign: 'left', padding: '12px 14px', borderRadius: 12, border: '1px solid #E3EAF8', background: 'white', cursor: 'pointer' }}>
              <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
                <span style={{ minWidth: 0, fontSize: 15, fontWeight: 800, color: '#0D1828', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {title}{via && <span style={{ fontSize: 11, fontWeight: 600, color: '#9DAEC8' }}> via {via}</span>}
                </span>
                <span style={{ flexShrink: 0, fontSize: 11, fontWeight: 700, color: INST, background: '#F6F2FF', borderRadius: 999, padding: '2px 8px' }}>
                  {p.instalment_n && p.instalment_count ? `${p.instalment_n} of ${p.instalment_count}` : 'Plan'}
                </span>
              </span>
              <span style={{ display: 'block' }}>
                <Progress n={p.instalment_n} count={p.instalment_count} />
                <span style={{ display: 'block', fontSize: 11, color: '#5A6A85', marginTop: 4 }}>
                  {p.pending_instalments != null ? `${p.pending_instalments} instalment${p.pending_instalments === 1 ? '' : 's'} left` : ''}
                  {monthName(p.last_instalment_month) ? ` · last one in ${monthName(p.last_instalment_month)}` : ''}
                </span>
              </span>
              <span style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <span style={{ background: '#F6F2FF', borderRadius: 10, padding: '8px 10px' }}>
                  <span style={{ display: 'block', fontSize: 11, color: '#5A6A85' }}>This month&apos;s EMI</span>
                  <span style={{ display: 'block', fontSize: 15, fontWeight: 800, color: INST }}>{money(p.instalment_amount_aed)}</span>
                </span>
                <span style={{ background: '#F8FAFF', borderRadius: 10, padding: '8px 10px' }}>
                  <span style={{ display: 'block', fontSize: 11, color: '#5A6A85' }}>{leftLabel(p)}</span>
                  <span style={{ display: 'block', fontSize: 15, fontWeight: 800, color: '#0D1828' }}>{p.remaining_aed != null ? money(p.remaining_aed) : '—'}</span>
                </span>
              </span>
            </button>
          )
        })}
      </div>
      <div style={{ fontSize: 11, color: '#9DAEC8', marginTop: 10 }}>&quot;Principal left&quot; is as printed by the bank; where it is not printed, the amount still to pay is shown.</div>
    </section>
    </div>,
    document.body,
  )
}

function Fact({ label, value, note, strong }: { label: string; value: React.ReactNode; note?: string | null; strong?: boolean }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '9px 0', borderBottom: '1px solid #EEF3FF' }}>
      <div>
        <div style={{ fontSize: 13, color: '#5A6A85', fontWeight: 600 }}>{label}</div>
        {note && <div style={{ fontSize: 11, color: '#9DAEC8', marginTop: 2 }}>{note}</div>}
      </div>
      <div style={{ fontSize: strong ? 16 : 14, fontWeight: strong ? 800 : 700, color: '#0D1828', textAlign: 'right', whiteSpace: 'nowrap' }}>{value}</div>
    </div>
  )
}

export function InstalmentPlanModal({ plan, onClose }: { plan: InstalmentPlan; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const { title, via } = planTitle(plan)
  const p = plan
  const remainingNote = p.remaining_basis === 'printed_remaining_principal' ? 'Remaining principal, as printed by the bank'
    : p.remaining_basis === 'printed_pending_total' ? 'Total still pending, as printed by the bank'
    : p.remaining_basis === 'computed' ? 'Worked out from the monthly instalment' : null
  const cost = p.plan_cost_aed
  const rewardText = p.earns_reward === false ? 'Does not earn rewards'
    : p.earns_reward === true ? 'Earns rewards' : 'Depends on your card'

  // rendered into <body>: a parent with its own stacking layer would otherwise keep the site's top bar above the popup
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`Instalment plan: ${title}`} onClick={onClose}
      style={{ position: 'fixed', inset: 0, zIndex: 1100, background: 'rgba(13,24,40,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div onClick={e => e.stopPropagation()}
        style={{ width: '100%', maxWidth: 480, maxHeight: '90vh', overflowY: 'auto', background: 'white', borderRadius: 16, padding: 'clamp(16px, 4vw, 24px)', boxShadow: '0 12px 40px rgba(13,24,40,0.25)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: INST, letterSpacing: '0.05em', textTransform: 'uppercase' }}>{KIND_LABEL[p.plan_kind || 'unknown'] ?? 'Instalment plan'}</div>
            <div style={{ fontSize: 20, fontWeight: 800, color: '#0D1828', marginTop: 2 }}>{title}</div>
            {via && <div style={{ fontSize: 12, color: '#5A6A85' }}>Paid through {via}</div>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" style={{ border: 'none', background: '#EEF3FF', color: NAVY, borderRadius: 8, width: 32, height: 32, fontSize: 18, cursor: 'pointer', flexShrink: 0 }}>×</button>
        </div>

        <div style={{ margin: '16px 0 6px', padding: '14px 16px', borderRadius: 12, background: '#F6F2FF' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, marginBottom: 8 }}>
            <span style={{ fontSize: 14, fontWeight: 800, color: '#0D1828' }}>
              {p.instalment_n && p.instalment_count ? `Instalment ${p.instalment_n} of ${p.instalment_count}` : 'Instalment'}
            </span>
            <span style={{ fontSize: 18, fontWeight: 800, color: INST }}>{money(p.instalment_amount_aed)}</span>
          </div>
          <Progress n={p.instalment_n} count={p.instalment_count} />
          <div style={{ fontSize: 11, color: '#5A6A85', marginTop: 6 }}>
            {p.pending_instalments != null ? `${p.pending_instalments} instalment${p.pending_instalments === 1 ? '' : 's'} left` : ''}
            {monthName(p.last_instalment_month) ? ` · last one in ${monthName(p.last_instalment_month)}` : ''}
          </div>
        </div>

        <div>
          <Fact label="What it is for" value={p.merchant ? title : (p.plan_name ? tidy(p.plan_name) : '—')} note={p.merchant ? null : 'The bank does not print the merchant for this plan'} />
          <Fact label="Principal" value={money(p.principal_aed)} note={p.principal_aed == null ? 'Not printed on this statement' : 'The amount put on instalments'} />
          <Fact label="Monthly instalment" value={money(p.instalment_amount_aed)} note={p.billed_in_amount_due === false ? "Not part of this statement's amount due" : "Billed on this statement"} />
          <Fact label="Paid so far" value={money(p.paid_to_date_aed)} note={p.instalment_n ? `${p.instalment_n} instalment${p.instalment_n === 1 ? '' : 's'}, this one included` : null} />
          <Fact label="Left to pay" value={money(p.remaining_aed)} note={remainingNote} strong />
          <Fact label="Total you will pay" value={money(p.total_payable_aed)} note={p.instalment_count ? `${p.instalment_count} × ${money(p.instalment_amount_aed)}` : null} />
          <Fact label="Cost of the plan" value={cost == null ? '—' : cost === 0 ? '0% · no extra cost' : money(cost)}
            note={cost == null ? 'Needs the principal, which is not printed' : cost === 0 ? 'Total payable equals the principal' : 'Total payable minus the principal (interest or fees)'} />
          {fullDate(p.origin_date) && <Fact label="Plan started" value={fullDate(p.origin_date)} />}
          {monthName(p.last_instalment_month) && <Fact label="Last instalment" value={monthName(p.last_instalment_month)} note="Estimated from this statement's month" />}
          <Fact label="Rewards" value={rewardText} note={p.earns_reward === false ? 'Cash and balance transfers never earn rewards' : p.earns_reward == null ? 'Banks differ on whether instalments earn' : null} />
        </div>
        {p.amount_due_check === 'passed' && (
          <div style={{ fontSize: 11, color: '#00A67E', marginTop: 10 }}>✓ Matches the amount due printed on the statement</div>
        )}
      </div>
    </div>,
    document.body,
  )
}
