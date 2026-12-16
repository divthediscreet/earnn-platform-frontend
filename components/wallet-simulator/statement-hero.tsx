'use client'

// The main promo of the statement page: the user's card against the best card, or set of up to three, that the engine
// finds for ALL the statement's purchases. Figures come from the same run "Find my better cards" opens.

import type { RewardMode } from '@/lib/wallet-simulator/api'
import { CardArt, useCountUp } from './card-art'
import type { FocusComparison } from './focus-compare'
import { isAlreadyGood } from './gap-popup'
import { isSameCard } from './worth-switching'

const GOLD = '#FFC933'
const MINT = '#4ADE9C'

export function StatementHero({ compare, mode, total, currentCard, submitting, onFind, controls }: {
  compare: FocusComparison; mode: RewardMode; total: number
  currentCard: { id: string; name: string; bank: string | null } | null
  submitting: boolean; onFind: () => void; controls: React.ReactNode
}) {
  const miles = mode === 'miles'
  const amt = (n: number) => miles ? `${Math.round(n).toLocaleString('en-AE')} miles` : `AED ${Math.round(n).toLocaleString('en-AE')}`
  const ready = compare.status === 'ready' ? compare : null
  const current = ready?.current ?? null
  const best = ready?.best ?? null

  const got = current ? Math.round(current.monthly_reward_aed) : 0
  const diff = best && current ? best.monthly_reward_aed - current.monthly_reward_aed : 0
  const gain = Math.max(0, Math.round(diff))
  const yearly = Math.round(Math.abs(diff * 12))
  const fees = best ? Math.round(best.total_fee_aed) : 0
  const extraFees = best && current ? best.total_fee_aed - current.total_fee_aed : 0
  const afterFees = Math.round(diff * 12 - extraFees) // cashback only: miles cannot be netted against a fee in AED
  const sameCard = isSameCard(best, currentCard?.id)
  const good = !!current && !!best && (sameCard || isAlreadyGood(diff, current.monthly_reward_aed, mode) || (!miles && afterFees <= 0))
  const promo = !!current && !good
  const times = promo && got > 0 ? (got + gain) / got : 0

  const shownGain = useCountUp(promo ? gain : 0, 1400)
  const shownBest = useCountUp(!current && best ? Math.round(best.monthly_reward_aed) : 0, 1400)

  const cards = best ? best.per_card.map(p => ({ id: p.card_id, name: p.card_name, bank: p.bank_name })) : []
  const setName = cards.length === 1 ? 'this card' : `these ${cards.length} cards`

  return (
    <section aria-label="Find better cards for all your spending" className="sh">
      <style>{`
        .sh { position: relative; overflow: hidden; border-radius: 22px; margin-top: 8px; color: white;
              background: radial-gradient(120% 90% at 85% 0%, #2A5BD0 0%, #0E3785 45%, #061A45 100%); box-shadow: 0 18px 44px rgba(6,26,69,0.35); }
        .sh-in { position: relative; padding: clamp(18px, 4vw, 34px); }
        .sh-top { display: grid; grid-template-columns: minmax(0, 1fr) 200px; gap: 16px; align-items: center; }
        .sh-big { font-size: clamp(46px, 11vw, 92px); font-weight: 900; line-height: 1; letter-spacing: -2px; color: ${GOLD}; text-shadow: 0 6px 24px rgba(255,201,51,0.35); }
        .sh-vs { display: grid; grid-template-columns: minmax(0, 1fr) 44px minmax(0, 1.7fr); gap: 10px; align-items: stretch; margin-top: 22px; }
        .sh-box { border-radius: 16px; padding: 14px; background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.16); min-width: 0; }
        .sh-box.best { background: rgba(74,222,156,0.14); border: 2px solid ${MINT}; }
        .sh-bar { height: 10px; border-radius: 6px; background: rgba(255,255,255,0.14); margin-top: 8px; overflow: hidden; }
        .sh-bar i { display: block; height: 100%; border-radius: 6px; transform-origin: left; animation: sh-grow 1.4s cubic-bezier(.2,.8,.2,1) both; }
        .sh-arrow { align-self: center; justify-self: center; width: 40px; height: 40px; border-radius: 50%; background: ${GOLD}; color: #061A45; display: grid; place-items: center; font-size: 22px; font-weight: 900; animation: sh-nudge 1.4s ease-in-out infinite; }
        .sh-cards { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 10px; }
        .sh-card { flex: 1 1 76px; max-width: 150px; min-width: 0; animation: sh-rise .7s cubic-bezier(.2,.8,.2,1) both; }
        .sh-go { position: relative; overflow: hidden; width: 100%; border: 0; border-radius: 14px; padding: 19px 14px; font-size: clamp(16px, 2.6vw, 20px); font-weight: 900; color: #061A45; background: linear-gradient(90deg, #FFC933, #FFE08A); cursor: pointer; animation: sh-glow 2s ease-in-out infinite; }
        .sh-go::after { content: ''; position: absolute; top: 0; bottom: 0; width: 60px; background: linear-gradient(90deg, transparent, rgba(255,255,255,0.8), transparent); transform: skewX(-20deg); animation: sh-shine 2.8s ease-in-out infinite; }
        .sh-go:disabled { cursor: default; opacity: .75; }
        .sh-drop { position: absolute; top: -40px; font-size: 20px; opacity: 0; animation: sh-fall 6s linear infinite; pointer-events: none; }
        .sh-hop { animation: sh-hop 2.2s ease-in-out infinite; }
        @keyframes sh-fall { 0% { transform: translateY(0) rotate(0); opacity: 0; } 10% { opacity: .55; } 100% { transform: translateY(620px) rotate(220deg); opacity: 0; } }
        @keyframes sh-grow { from { transform: scaleX(0); } to { transform: scaleX(1); } }
        @keyframes sh-rise { from { transform: translateY(18px) rotate(-6deg); opacity: 0; } to { transform: none; opacity: 1; } }
        @keyframes sh-nudge { 0%, 100% { transform: translateX(-3px); } 50% { transform: translateX(4px); } }
        @keyframes sh-hop { 0%, 100% { transform: translateY(0); } 45% { transform: translateY(-10px); } }
        @keyframes sh-glow { 0%, 100% { box-shadow: 0 0 0 0 rgba(255,201,51,0.55); } 50% { box-shadow: 0 0 0 10px rgba(255,201,51,0); } }
        @keyframes sh-shine { 0% { left: -80px; } 55%, 100% { left: 110%; } }
        @media (max-width: 640px) {
          .sh-top { grid-template-columns: minmax(0, 1fr); }
          .sh-art { display: none; }
          .sh-vs { grid-template-columns: minmax(0, 1fr); }
          .sh-arrow { transform: rotate(90deg); animation: none; }
        }
        @media (prefers-reduced-motion: reduce) { .sh-drop { display: none; } .sh-bar i, .sh-arrow, .sh-card, .sh-go, .sh-go::after, .sh-hop { animation: none; } .sh-go::after { display: none; } }
      `}</style>

      {[6, 22, 41, 58, 73, 91].map((left, i) => (
        <span key={left} aria-hidden className="sh-drop" style={{ left: `${left}%`, animationDelay: `${i * 1.1}s` }}>{miles ? '✈️' : '🪙'}</span>
      ))}

      <div className="sh-in">
        <div className="sh-top">
          <div style={{ minWidth: 0 }}>
            <span style={{ display: 'inline-block', background: 'rgba(255,255,255,0.14)', borderRadius: 999, padding: '4px 12px', fontSize: 11, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
              All your spending · AED {Math.round(total).toLocaleString('en-AE')}
            </span>
            <h2 style={{ margin: '10px 0 0', color: 'white', fontSize: 'clamp(18px, 2.6vw, 24px)', fontWeight: 900, lineHeight: 1.2, letterSpacing: '-0.4px' }}>
              {promo ? <><span style={{ display: 'block', fontSize: 'clamp(25px, 3.5vw, 38px)', letterSpacing: '-0.8px', lineHeight: 1.14, textWrap: 'balance' }}>You could be earning far more rewards</span><span style={{ display: 'block', marginTop: 4 }}>than you do today.</span></>
                : good ? 'Nice. Your card is already doing well.'
                : best ? 'See what your spending could earn.'
                : 'Are you getting everything your spending is worth?'}
            </h2>

            {promo && (
              <>
                <div style={{ fontSize: 13, fontWeight: 700, color: MINT, margin: '14px 0 2px', textTransform: 'uppercase', letterSpacing: '0.08em' }}>You are missing out on</div>
                <div className="sh-big">+{Math.round(shownGain).toLocaleString('en-AE')}</div>
                <div style={{ fontSize: 'clamp(17px, 3vw, 24px)', fontWeight: 800 }}>{miles ? 'miles' : 'AED cashback'} every month</div>
                <div style={{ marginTop: 6, fontSize: 14, color: '#C9D8F5' }}>That is <b style={{ color: 'white' }}>{amt(yearly)}</b> more a year, if every month looks like this one.</div>
              </>
            )}
            {!current && best && (
              <>
                <div className="sh-big" style={{ marginTop: 12 }}>{Math.round(shownBest).toLocaleString('en-AE')}</div>
                <div style={{ fontSize: 'clamp(17px, 3vw, 24px)', fontWeight: 800 }}>{miles ? 'miles' : 'AED cashback'} a month is possible</div>
              </>
            )}
            {!best && (
              <div style={{ marginTop: 12, fontSize: 15, color: '#C9D8F5', lineHeight: 1.5 }}>
                {compare.status === 'need_salary' ? 'Enter your monthly salary below and we will show how much more you could earn.'
                  : compare.status === 'loading' ? 'Testing UAE cards against your spending…'
                  : 'We will test UAE cards against your spending and show the best card, or set of up to three.'}
              </div>
            )}
          </div>

          <svg aria-hidden className="sh-art" viewBox="0 0 200 190" style={{ width: 200 }}>
            <g className="sh-hop">
              {[[52, 30], [100, 12], [150, 34]].map(([x, y]) => (
                <g key={x}><circle cx={x} cy={y} r="14" fill={GOLD} stroke="#B7791F" strokeWidth="2.5" /><text x={x} y={y + 5} textAnchor="middle" fontSize="14">{miles ? '✈' : '★'}</text></g>
              ))}
              <rect x="44" y="62" width="112" height="22" rx="8" fill="#082666" />
              <rect x="30" y="74" width="140" height="96" rx="24" fill="#3D6FE0" />
              <rect x="134" y="106" width="44" height="34" rx="11" fill="#6E95F0" /><circle cx="148" cy="123" r="6" fill={GOLD} />
              <path d="M58 108 Q68 96 78 108 M96 108 Q106 96 116 108" stroke="white" strokeWidth="5" strokeLinecap="round" fill="none" />
              <path d="M62 126 Q87 160 112 126 Z" fill="#061A45" /><path d="M76 144 Q87 136 98 144 Q87 154 76 144 Z" fill="#FF7A8A" />
              <circle cx="50" cy="126" r="7" fill="#FF9DB0" opacity=".8" /><circle cx="124" cy="126" r="7" fill="#FF9DB0" opacity=".8" />
            </g>
            <ellipse cx="100" cy="180" rx="62" ry="6" fill="#000" opacity=".22" />
          </svg>
        </div>

        {best && (
          <div className="sh-vs" style={current && !sameCard ? undefined : { gridTemplateColumns: 'minmax(0, 1fr)' }}>
            {current && (
              <>
                <div className="sh-box">
                  <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.08em', color: '#C9D8F5' }}>YOUR CARD TODAY</div>
                  {currentCard && <div style={{ maxWidth: 150, marginTop: 10, filter: 'grayscale(0.5)' }}><CardArt card={currentCard} size="sm" /></div>}
                  <div style={{ fontSize: 24, fontWeight: 900, marginTop: 8 }}>{amt(got)}<span style={{ fontSize: 12, fontWeight: 600, color: '#C9D8F5' }}> / month</span></div>
                  <div className="sh-bar"><i style={{ width: `${Math.max(3, Math.min(100, got / Math.max(got + gain, 1) * 100))}%`, background: '#FF8B7B' }} /></div>
                </div>
                {!sameCard && <div aria-hidden className="sh-arrow">→</div>}
              </>
            )}
            {sameCard ? (
              <div style={{ fontSize: 13, color: '#C9D8F5', lineHeight: 1.5, gridColumn: '1 / -1' }}>Your card is already the best one we found for this spending, so there is nothing to switch to.</div>
            ) : (
            <div className="sh-box best">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.08em', color: MINT }}>WHAT WE SUGGEST</span>
                {times >= 1.5 && <span style={{ background: MINT, color: '#06331F', borderRadius: 999, padding: '2px 10px', fontSize: 12, fontWeight: 900 }}>{times >= 10 ? Math.round(times) : times.toFixed(1)}× your card</span>}
              </div>
              <div className="sh-cards">
                {cards.map((c, i) => (
                  <div key={c.id} className="sh-card" style={{ animationDelay: `${0.25 + i * 0.18}s` }}>
                    <CardArt card={c} size="sm" eager />
                    <div style={{ fontSize: 11, lineHeight: 1.3, marginTop: 4, color: '#E5EEFF' }}>{c.name}</div>
                  </div>
                ))}
              </div>
              <div style={{ fontSize: 24, fontWeight: 900, marginTop: 8 }}>{amt(best.monthly_reward_aed)}<span style={{ fontSize: 12, fontWeight: 600, color: '#C9D8F5' }}> / month</span></div>
              <div className="sh-bar"><i style={{ width: '100%', background: MINT }} /></div>
            </div>
            )}
          </div>
        )}

        <div style={{ marginTop: 18, background: 'white', color: '#0D1828', borderRadius: 18, padding: 14 }}>
          {controls}
          <button type="button" className="sh-go" onClick={onFind} disabled={submitting}>
            {submitting ? 'Finding your best cards…'
              : promo ? `Show me how to earn ${amt(gain)} more →`
              : good ? 'See the best cards for my spending →'
              : 'Find my better cards →'}
          </button>
        </div>

        {best && (
          <div style={{ marginTop: 10, fontSize: 11, color: '#9FB6E4', lineHeight: 1.5 }}>
            Estimate from this statement alone, for cards your salary qualifies for.
            {fees > 0 && ` ${setName[0].toUpperCase()}${setName.slice(1)} carr${cards.length === 1 ? 'ies' : 'y'} card fees of AED ${fees.toLocaleString('en-AE')} a year${!miles && current && promo ? `, so you keep about AED ${afterFees.toLocaleString('en-AE')} more a year after fees` : ''}.`}
          </div>
        )}
      </div>
    </section>
  )
}
