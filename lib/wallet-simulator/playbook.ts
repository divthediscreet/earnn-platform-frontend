// lib/wallet-simulator/playbook.ts — turns the backend's allocation into "which card do I use?" rows.
// Pure presentation: every amount and reward comes straight from the API (only summed per group for
// display); no reward is calculated here.

import type { AllocationLine, SpendGroup, Wallet } from './api'

/** Spend placed on a card mainly to reach that card's monthly minimum (it earns a low rate here, but
 *  reaching the minimum unlocks the card's higher rate elsewhere). Derived only from API fields. */
export type ThresholdNote = { minSpend: number; unlockRate: number; unlockGroup: string }

export type PlaybookEntry = {
  cardId: string
  amount: number        // monthly spend on this card for the group
  monthlyReward: number // backend reward for that spend
  rate: number          // headline rate of the rule earning it
  limitReached: boolean // part of this spend is past the rule's bonus limit
  paymentCondition: string | null
  merchantList: string | null
  threshold?: ThresholdNote
}

export type PlaybookRow = {
  key: string           // unique per row: a category can have one row per merchant
  group: string
  merchant: string | null // whose spend this row is, when a category's merchants go to different cards
  monthlySpend: number
  monthlyReward: number
  /**
   * single   — the whole group goes to one card.
   * sequence — the backend splits the spend across cards: use `entries[0]` for the first
   *            `entries[0].amount` a month, then the next card for the remainder. Entries are ordered by
   *            the reward rate each card actually earns on its share (highest first), so the best rate
   *            is used first (founder, 2026-10-02).
   */
  kind: 'single' | 'sequence'
  entries: PlaybookEntry[]
}

const EPS = 1e-9
const groupOf = (a: AllocationLine) => a.group ?? 'miscellaneous'

/** The card's best-rate spend, when this spend sits on the card at a lower rate and the card's
 *  current rates depend on a monthly minimum (band_min_spend_aed > 0). */
function thresholdNote(wallet: Wallet, cardId: string, group: string, rate: number): ThresholdNote | undefined {
  const card = wallet.per_card.find(c => c.card_id === cardId)
  if (!card || card.band_min_spend_aed <= 0) return undefined
  const best = wallet.allocation
    .filter(a => a.card_id === cardId && groupOf(a) !== group)
    .sort((x, y) => y.rate - x.rate)[0]
  if (!best || best.rate <= rate + EPS) return undefined
  return { minSpend: card.band_min_spend_aed, unlockRate: best.rate, unlockGroup: groupOf(best) }
}

/** A category's allocation lines, as one block, or one block per merchant when the merchants are on different cards or
 *  earn at different rates (statement runs): one row must never show one merchant's bonus against another's spend. */
function blocks(lines: AllocationLine[]): { merchant: string | null; lines: AllocationLine[] }[] {
  const byMerchant = new Map<string, AllocationLine[]>()
  for (const a of lines) byMerchant.set(a.merchant ?? '', [...(byMerchant.get(a.merchant ?? '') ?? []), a])
  const earning = new Set([...byMerchant.values()].map(ls => ls.map(l => `${l.card_id}@${l.rate.toFixed(3)}`).sort().join()))
  if (byMerchant.size < 2 || earning.size < 2) return [{ merchant: null, lines }]
  return [...byMerchant].map(([merchant, ls]) => ({ merchant: merchant || 'Other merchants', lines: ls }))
}

export function buildPlaybook(wallet: Wallet | null, groups: SpendGroup[]): PlaybookRow[] {
  if (!wallet || wallet.cards.length === 0) return []
  const rows: PlaybookRow[] = []
  for (const g of groups) for (const block of blocks(wallet.allocation.filter(a => groupOf(a) === g.group))) {
    const perCard = new Map<string, AllocationLine[]>()
    for (const a of block.lines) {
      perCard.set(a.card_id, [...(perCard.get(a.card_id) ?? []), a])
    }
    if (perCard.size === 0) continue
    const entries: PlaybookEntry[] = [...perCard.entries()].map(([cardId, lines]) => {
      const amount = lines.reduce((s, l) => s + l.amount_aed, 0)
      const monthlyReward = lines.reduce((s, l) => s + l.monthly_reward_aed, 0)
      const rate = Math.max(...lines.map(l => l.rate))
      const conditionLine = [...lines].sort((a, b) => b.monthly_reward_aed - a.monthly_reward_aed || b.rate - a.rate)[0]
      return {
        cardId, amount, monthlyReward, rate,
        limitReached: lines.some(l => l.post_cap_spend_aed > 0.005),
        paymentCondition: conditionLine.payment_condition_and_other_restrictions,
        merchantList: conditionLine.merchant_list,
        threshold: thresholdNote(wallet, cardId, g.group, rate),
      }
    }).sort((x, y) => (y.monthlyReward / y.amount) - (x.monthlyReward / x.amount) || y.rate - x.rate
      || y.amount - x.amount || x.cardId.localeCompare(y.cardId))
    const kind: PlaybookRow['kind'] = entries.length === 1 ? 'single' : 'sequence'
    rows.push({
      key: `${g.group}|${block.merchant ?? ''}`,
      group: g.group,
      merchant: block.merchant,
      monthlySpend: block.merchant === null ? g.monthly_spend_aed : block.lines.reduce((s, l) => s + l.amount_aed, 0),
      monthlyReward: entries.reduce((s, e) => s + e.monthlyReward, 0),
      kind,
      entries,
    })
  }
  // most rewarding categories first (founder, 2026-09-30)
  return rows.sort((x, y) => y.monthlyReward - x.monthlyReward || y.monthlySpend - x.monthlySpend)
}

/** Spend groups a card handles in this wallet, most rewarding first (for "what each card is doing"). */
export function cardGroups(wallet: Wallet, cardId: string): string[] {
  const byGroup = new Map<string, number>()
  for (const a of wallet.allocation) {
    if (a.card_id !== cardId) continue
    const g = groupOf(a)
    byGroup.set(g, (byGroup.get(g) ?? 0) + a.monthly_reward_aed)
  }
  return [...byGroup.entries()].sort((x, y) => y[1] - x[1]).map(([g]) => g)
}

export function sameCards(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every(id => b.includes(id))
}

export function walletKey(ids: string[]): string {
  return [...ids].sort().join('|')
}
