'use client'

// The engine run behind the low-reward section: the same request "Find me a better card for these" sends, so the section and
// the result page quote the same figures.

import { useEffect, useState } from 'react'
import { evaluateWallet, recommendWallet, type RewardMode, type SimulatorRequest, type StatementSpendRow, type Wallet } from '@/lib/wallet-simulator/api'

export type FocusComparison =
  | { status: 'loading' | 'need_salary' | 'unavailable' }
  | { status: 'ready'; best: Wallet; current: Wallet | null } // current: null when there is no card to compare

export function useFocusComparison(spend: StatementSpendRow[] | null, salary: number, mode: RewardMode | null, cardId: string | null): FocusComparison {
  const key = spend?.length && salary > 0 && mode ? JSON.stringify({ spend, salary, mode, cardId }) : null
  const [done, setDone] = useState<{ key: string; value: FocusComparison } | null>(null)

  useEffect(() => {
    if (!key) return
    const { spend, salary, mode, cardId } = JSON.parse(key)
    const request: SimulatorRequest = { spend_summary: spend, salary_aed: salary, reward_mode: mode }
    const controller = new AbortController()
    const timer = setTimeout(() => {   // wait while the salary is still being typed
      Promise.all([recommendWallet(request, controller.signal), cardId ? evaluateWallet(request, [cardId], controller.signal) : null])
        .then(([result, current]) => setDone({ key, value: { status: 'ready', best: result.strategies?.[0]?.wallet ?? result.recommendation.wallet, current: current?.wallet ?? null } }))
        .catch(e => { if ((e as Error).name !== 'AbortError') setDone({ key, value: { status: 'unavailable' } }) })
    }, 600)
    return () => { clearTimeout(timer); controller.abort() }
  }, [key])

  if (!key) return { status: spend?.length && salary <= 0 ? 'need_salary' : 'loading' }
  return done?.key === key ? done.value : { status: 'loading' }
}
