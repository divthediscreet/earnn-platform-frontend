'use client'

// Full-page statement analysis: the page that follows the upload step on /analyse.
// Shows the dashboard, the detected card and salary, then runs the same "best cards" flow as before.

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { StatementReview, type StatementSubmit } from '@/components/wallet-simulator/statement-upload'
import { SimulatorStyles } from '@/components/wallet-simulator/spend-entry'
import { ComparisonPopup, buildGapData, type GapData } from '@/components/wallet-simulator/gap-popup'
import { CardColumnsLoader, loadCardIds, preloadCardImages } from '@/components/wallet-simulator/loading-columns'
import { evaluateWallet, recommendWallet, saveSession, SimulatorApiError, type SimulatorRequest } from '@/lib/wallet-simulator/api'
import { clearStatementReview, loadStatementReview } from '@/lib/statement-review-store'

export default function StatementAnalysisPage() {
  const router = useRouter()
  const [review, setReview] = useState<Record<string, unknown> | null | undefined>(undefined) // undefined = still reading storage
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [gap, setGap] = useState<GapData | null>(null)
  const [animCardIds, setAnimCardIds] = useState<string[]>([])

  useEffect(() => {
    const r = loadStatementReview()
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReview(r)
    if (!r) router.replace('/analyze-my-statement')
    loadCardIds().then(ids => { preloadCardImages(ids); setAnimCardIds(ids) })
  }, [router])

  // Best wallet + (if the user's card is known) that card on the same spend, then the "reward gap" popup.
  const submitStatement = async (s: StatementSubmit) => {
    setError('')
    setLoading(true)
    const request: SimulatorRequest = { spend_summary: s.spend_summary, salary_aed: s.salary_aed, reward_mode: s.rewardMode }
    try {
      const [result, current] = await Promise.all([
        recommendWallet(request),
        // the focused search goes straight to the result: the statement page has already shown the comparison
        s.currentCardId && !s.focus ? evaluateWallet(request, [s.currentCardId]).catch(() => null) : Promise.resolve(null),
      ])
      saveSession({ request, result, focus: s.focus })
      if (current) {
        // the same pick the result page shows first, so the two screens quote one figure
        setGap(buildGapData(result.strategies?.[0]?.wallet ?? result.recommendation.wallet, current.wallet, result.spend.groups, s.rewardMode))
        return // the popup sits on top of the loading screen; its button continues to the result page
      }
      router.push('/analyse/result')
    } catch (e) {
      setError(e instanceof SimulatorApiError ? e.message : 'Something went wrong. Please try again.')
      setLoading(false)
    }
  }

  if (!review) return <div className="min-h-[60vh]" aria-busy="true" />

  return (
    <div className="sim-page">
      <div style={{ maxWidth: 1100, margin: '0 auto', padding: '20px 16px 0' }}>
        <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#5A6A85' }}>Your statement analysis</div>
        <h1 style={{ margin: '4px 0 0', fontSize: 'clamp(24px, 5vw, 32px)', fontWeight: 800, color: '#0D1828', letterSpacing: '-0.5px' }}>Here is how you spend</h1>
      </div>
      <div style={{ maxWidth: 1100, margin: '0 auto', padding: '0 16px' }}>
        {/* keyed by the statement: a different statement starts with fresh card, tab and reward state */}
        <StatementReview key={String(review.statement_ref || review.document_key || '')} review={review} onSubmit={submitStatement} submitting={loading} submitError={error}
          onBack={() => { clearStatementReview(); router.push('/analyze-my-statement') }} />
      </div>

      {loading && (
        <CardColumnsLoader cardIds={animCardIds} title="Building your smart wallet…"
          subtitle="Testing every combination of up to three UAE cards against your spending" />
      )}
      {gap && <ComparisonPopup data={gap} onContinue={() => { setGap(null); router.push('/analyse/result') }} />}
      <SimulatorStyles />
    </div>
  )
}
