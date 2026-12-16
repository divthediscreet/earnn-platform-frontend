// One rule for "is a better card worth the bother?". The hero, the main button's pop-up and the low-reward section all ask it,
// so they can never disagree: a gain counts only when it reaches the larger of a money floor and a share of what the card
// already earns. Two outcomes: below it the page stays calm, at or above it the page raises the alarm.

import type { RewardMode, Wallet } from '@/lib/wallet-simulator/api'

export const SWITCH_FLOOR_AED = 30      // a gain under AED 30 a month (AED 360 a year) is not worth switching for
export const SWITCH_SHARE = 0.10        // nor is one under 10% of what the card already earns
const AED_PER_MILE = 0.03               // only to express the floor in miles (about 1,000 miles)

/** The smallest monthly gain worth acting on: max(AED 30, 10% of the monthly reward earned now). Amounts are in the unit of `mode`. */
export function switchThreshold(currentMonthly: number, mode: RewardMode): number {
  const floor = mode === 'miles' ? SWITCH_FLOOR_AED / AED_PER_MILE : SWITCH_FLOOR_AED
  return Math.max(floor, SWITCH_SHARE * Math.max(0, currentMonthly))
}

export const worthSwitching = (gain: number, currentMonthly: number, mode: RewardMode) => gain >= switchThreshold(currentMonthly, mode)

/** The best set is just the card the user already has: there is nothing to switch to. */
export const isSameCard = (best: Wallet | null | undefined, currentCardId: string | null | undefined) =>
  !!best && !!currentCardId && best.cards.length === 1 && best.cards[0] === currentCardId
