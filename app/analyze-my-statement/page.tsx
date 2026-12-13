'use client'

// "Analyze My Statement": the landing page for the statement route. The upload box is the same component
// "Find my best cards" uses, and a parsed statement opens the same full-page analysis.

import { useRouter } from 'next/navigation'
import { StatementUpload } from '@/components/wallet-simulator/statement-upload'
import { SimulatorStyles } from '@/components/wallet-simulator/spend-entry'
import { saveStatementReview } from '@/lib/statement-review-store'

const GAINS = [
  { icon: '🔍', title: 'Where you lose rewards', text: 'The purchases that earned little or nothing on your card.' },
  { icon: '💳', title: 'A better card for you', text: 'The card, or set of up to three, that could earn more.' },
  { icon: '📊', title: 'Where your money goes', text: 'Categories, shops, instalments and recurring charges.' },
]
const TRUST = [
  { icon: '🛡️', label: 'No bank login required' },
  { icon: '✂️', label: 'Personal details masked before any outside processing' },
  { icon: '🔐', label: 'Stored privately, access restricted' },
  { icon: '🤝', label: 'Your data is never sold' },
]

export default function AnalyzeMyStatementPage() {
  const router = useRouter()
  const toUpload = () => document.getElementById('upload')?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  return (
    <div className="sim-page">
      <style>{`
        .ams-hero { position: relative; overflow: hidden; border-radius: 22px; color: white; padding: clamp(22px, 4vw, 44px);
          background: radial-gradient(120% 90% at 85% 0%, #2A5BD0 0%, #0E3785 45%, #061A45 100%);
          display: grid; grid-template-columns: minmax(0, 1fr) 240px; gap: 24px; align-items: center; }
        .ams-gains { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-top: 10px; }
        .ams-trust { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px 18px; margin: 0 0 14px; font-size: 12px; color: #5A6A85; }
        .ams-scan { animation: ams-scan 2.6s ease-in-out infinite; }
        @keyframes ams-scan { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(92px); } }
        @media (max-width: 720px) { .ams-hero { grid-template-columns: minmax(0, 1fr); } .ams-art { display: none; } .ams-gains { grid-template-columns: minmax(0, 1fr); } }
        @media (prefers-reduced-motion: reduce) { .ams-scan { animation: none; } }
      `}</style>
      <div style={{ maxWidth: 1040, margin: '0 auto', padding: '20px 16px 48px' }}>
        <section className="ams-hero">
          <div style={{ minWidth: 0 }}>
            <h1 style={{ margin: 0, color: 'white', fontSize: 'clamp(28px, 5vw, 44px)', fontWeight: 900, letterSpacing: '-1px', lineHeight: 1.12 }}>Analyze Your Card Statement</h1>
            <p style={{ margin: '12px 0 20px', maxWidth: 520, fontSize: 'clamp(15px, 2vw, 18px)', lineHeight: 1.55, color: '#D6E2FF' }}>
              See where you are losing rewards, and get a better card recommendation based on what you actually spend.
            </p>
            <button type="button" onClick={toUpload} style={{ border: 0, borderRadius: 12, padding: '15px 28px', fontSize: 17, fontWeight: 900, color: '#061A45', background: 'linear-gradient(90deg, #FFC933, #FFE08A)', cursor: 'pointer' }}>
              Upload my statement →
            </button>
          </div>
          <svg aria-hidden className="ams-art" viewBox="0 0 220 200" style={{ width: 240 }}>
            <rect x="42" y="14" width="128" height="172" rx="14" fill="white" />
            <rect x="58" y="32" width="62" height="10" rx="5" fill="#0E3785" />
            {[60, 82, 104, 126, 148].map((y, i) => (
              <g key={y}>
                <rect x="58" y={y} width={i % 2 ? 54 : 66} height="7" rx="3.5" fill="#D6E0F5" />
                <rect x="134" y={y} width="20" height="7" rx="3.5" fill={i === 1 || i === 3 ? '#FF8B7B' : '#4ADE9C'} />
              </g>
            ))}
            <g className="ams-scan">
              <circle cx="160" cy="62" r="30" fill="rgba(255,201,51,0.25)" stroke="#FFC933" strokeWidth="7" />
              <path d="M181 84 L204 108" stroke="#FFC933" strokeWidth="11" strokeLinecap="round" />
            </g>
          </svg>
        </section>

        <div className="ams-gains">
          {GAINS.map(g => (
            <div key={g.title} style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'white', border: '1px solid #D6E0F5', borderRadius: 12, padding: '9px 12px' }}>
              <span aria-hidden style={{ fontSize: 20, flexShrink: 0 }}>{g.icon}</span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 800, color: '#0D1828', lineHeight: 1.3 }}>{g.title}</div>
                <div style={{ fontSize: 11.5, color: '#5A6A85', lineHeight: 1.35 }}>{g.text}</div>
              </div>
            </div>
          ))}
        </div>

        <section id="upload" aria-label="Upload my statement" style={{ marginTop: 28, scrollMarginTop: 84 }}>
          <h2 style={{ margin: '0 0 8px', textAlign: 'center', fontSize: 'clamp(20px, 3.4vw, 26px)', fontWeight: 800, color: '#0D1828' }}>Upload my statement</h2>
          <div className="ams-trust">{TRUST.map(t => <span key={t.label}>{t.icon} {t.label}</span>)}</div>
          <StatementUpload onParsed={r => { saveStatementReview(r); router.push('/analyse/statement') }}
            onManual={() => router.push('/find-my-best-cards?mode=manual')} />
        </section>
      </div>
      <SimulatorStyles />
    </div>
  )
}
