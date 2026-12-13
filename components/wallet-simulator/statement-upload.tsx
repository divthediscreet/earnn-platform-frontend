'use client'

// Statement-upload path of /analyse. Two parts:
//  - StatementUpload: PDF drop zone -> password check -> scan overlay; hands the parsed result to onParsed.
//  - StatementReview: the full-page analysis (dashboard, detected card, salary, "find best card"), shown on /analyse/statement.
// Difference from the old page: the review lists spend per GRANULAR category (the old one rolled it up to
// the 13 parent categories), and the statement's granular spend_summary feeds the simulator directly.

import { useCallback, useEffect, useRef, useState } from 'react'
import { uploadStatement, fetchCardDetail, getCardImageUrl } from '@/lib/api'
import { saveStatementReview } from '@/lib/statement-review-store'
import type { FocusSpend } from './statement-low-earn'
import { listSimulatorCards, type RewardMode, type StatementSpendRow } from '@/lib/wallet-simulator/api'
import { ParseDataDebug } from './parse-debug'
import CardSelectionFlow from '@/components/my-benefits/CardSelectionFlow'
import { SalaryPrompt } from './salary-prompt'
import { StatementDashboard } from './statement-dashboard'
import { parseDate, fmtDay } from './statement-utils'
import { RewardIntelligence, useStatementReport } from './statement-rewards'
import { STATEMENT_CONSENT_VERSION } from '@/lib/statement-consent'

type SummaryRow = { earnn_category_granular_code: string | null; total_spend_aed: number; transaction_count?: number }
type Merchant = { merchant_name: string; total_spend_aed: number; transaction_count: number }

export type StatementSubmit = { spend_summary: StatementSpendRow[]; salary_aed: number; currentCardId: string | null; rewardMode: RewardMode
  /** set when the search is only for the purchases that earned little */
  focus?: { amount_aed: number; categories: string[] } }

const NO_ROWS: never[] = []

/** Long PDF names run off the screen: keep the first 20 characters, then "…" and the extension. */
const shortFileName = (name: string) => {
  const dot = name.lastIndexOf('.')
  const ext = dot > 0 ? name.slice(dot) : ''
  const base = dot > 0 ? name.slice(0, dot) : name
  return base.length > 20 ? `${base.slice(0, 20)}…${ext}` : name
}

const aed = (n: number) => `AED ${n.toLocaleString('en-AE', { maximumFractionDigits: 0 })}`
const prettify = (code: string) => code.replace(/[_-]+/g, ' ').trim().replace(/\b\w/g, c => c.toUpperCase())

/** Granular summary: one row per granular category code, biggest first (statement rows already arrive per code). */
function granularSplit(rows: SummaryRow[]) {
  const by = new Map<string, { amount: number; count: number }>()
  for (const r of rows) {
    const code = (r.earnn_category_granular_code || 'unknown').trim().toLowerCase()
    const cur = by.get(code) ?? { amount: 0, count: 0 }
    cur.amount += Number(r.total_spend_aed) || 0
    cur.count += Number(r.transaction_count) || 0
    by.set(code, cur)
  }
  return [...by.entries()].filter(([, v]) => v.amount > 0)
    .map(([code, v]) => ({ code, label: code === 'unknown' ? 'Unmapped spend' : prettify(code), ...v }))
    .sort((a, b) => b.amount - a.amount)
}

/** Customer-friendly text for a failed statement upload (the backend's own message is technical). */
function uploadErrorText(code: unknown): string {
  switch (code) {
    case 'PDF_ENCRYPTED_NO_PASSWORD': return 'This PDF is password-protected. Please enter its password and try again.'
    case 'PDF_WRONG_PASSWORD': return 'That password did not open the PDF. Please check it and try again.'
    case 'CONSENT_REQUIRED': return 'Please tick the consent box to continue.'
    case 'NOT_CREDIT_CARD_STATEMENT': return 'We could not find the details we need in this file. It may be incomplete, or not a credit card statement.'
    case 'ALL_PARSERS_FAILED': return 'We were unable to read any data from this file. Please check the copy you uploaded and try again.'
    case 'PDF_READ_ERROR': return 'We could not open this PDF. The file may be damaged or not a normal PDF.'
    case 'GATEWAY_TIMEOUT': case 'GATEWAY_ERROR': return 'Our server is taking longer than usual. Please try again in a moment.'
    case 'REDACTION_FAILED': return 'We could not process this file securely just now. Please try again.'
    default: return 'We could not read this statement. It may be missing some details we need, or something went wrong on our side.'
  }
}

// Errors where the file itself is the likely problem: we show what a readable statement looks like.
const FILE_PROBLEM_CODES = new Set(['NOT_CREDIT_CARD_STATEMENT', 'PDF_READ_ERROR', 'PARSE_FAILED', 'ALL_PARSERS_FAILED', 'LLM_DISABLED', 'UNKNOWN'])
// Errors that are worth simply retrying with the same file.
const RETRY_SAME_FILE_CODES = new Set(['GATEWAY_TIMEOUT', 'GATEWAY_ERROR', 'REDACTION_FAILED', 'UNKNOWN', 'ALL_PARSERS_FAILED', 'LLM_DISABLED'])

/** What a readable statement needs, and what to do next, shown under a failed upload. */
function UploadHelp({ code, onChooseAnother, onRetry, onManual, busy }: {
  code: string
  onChooseAnother: () => void
  onRetry: () => void
  onManual?: () => void
  busy: boolean
}) {
  const fileProblem = FILE_PROBLEM_CODES.has(code)
  const button = (primary: boolean): React.CSSProperties => ({
    padding: '9px 14px', borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: busy ? 'not-allowed' : 'pointer',
    border: primary ? 'none' : '1px solid #C8D4E8', background: primary ? '#0E3785' : 'white', color: primary ? 'white' : '#0E3785',
  })
  return (
    <div style={{ background: '#F8FAFF', border: '1px solid #D6E0F5', borderRadius: 10, padding: '14px 16px', marginBottom: 14, fontSize: 13, color: '#0D1828' }}>
      {fileProblem && (
        <>
          <div style={{ fontWeight: 700, marginBottom: 6 }}>What we can read</div>
          <ul style={{ margin: '0 0 10px 18px', padding: 0, lineHeight: 1.6, color: '#5A6A85' }}>
            <li>A credit card statement saved as a <strong>PDF</strong> from your bank&apos;s app or website. Photos, screenshots and other file types are not supported.</li>
            <li>The <strong>complete statement</strong>: every page, not a single page or a summary.</li>
            <li>It should show the <strong>bank and card</strong>, the <strong>statement period dates</strong>, and the <strong>list of transactions</strong> with date, description and amount.</li>
            <li>If the PDF has a password, tell us so and enter it.</li>
          </ul>
        </>
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button type="button" onClick={onChooseAnother} disabled={busy} style={button(true)}>Choose another file</button>
        {RETRY_SAME_FILE_CODES.has(code) && <button type="button" onClick={onRetry} disabled={busy} style={button(false)}>Try this file again</button>}
        {onManual && <button type="button" onClick={onManual} disabled={busy} style={button(false)}>Enter my spending manually</button>}
      </div>
    </div>
  )
}

export function StatementUpload({ onParsed, onManual }: {
  onParsed: (result: any) => void
  onManual?: () => void   // switch the page to manual entry
}) {
  const [file, setFile] = useState<File | null>(null)
  const [passwordMode, setPasswordMode] = useState<'none' | 'has_password' | null>(null)
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [error, setError] = useState('')
  const [errorCode, setErrorCode] = useState('') // set only when the server rejected the upload
  const fileRef = useRef<HTMLInputElement>(null)

  const [consent, setConsent] = useState(false) // explicit consent, unticked by default
  const fileReady = !!file && (passwordMode === 'none' || (passwordMode === 'has_password' && password.trim().length > 0))
  const uploadReady = fileReady && consent
  // name the step that is actually still missing, in the order the form asks for them
  const missingStep = !file ? 'Select a statement to continue'
    : passwordMode === null ? 'Tell us if your PDF has a password'
    : !fileReady ? 'Enter your PDF password to continue'
    : 'Tick the consent box to continue'

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault(); setDragging(false)
    const f = e.dataTransfer.files[0]
    if (f?.type === 'application/pdf') { setFile(f); setPasswordMode(null); setPassword('') }
    else setError('Please upload a PDF file')
  }, [])

  // Auto-retries once on gateway timeout (the backend may be cold-starting), as the old page did.
  const handleUpload = async (isRetry = false) => {
    if (!consent) return setError('Please tick the consent box to continue')
    if (!file) return setError('Please select a PDF file first')
    if (passwordMode === null) return setError('Please confirm if your PDF has a password')
    if (passwordMode === 'has_password' && !password.trim()) return setError('Please enter your PDF password')
    setScanning(true)
    setErrorCode('')
    setError(isRetry ? 'Server was waking up — retrying now…' : '')
    try {
      const result = await uploadStatement(file, passwordMode === 'has_password' ? password.trim() : undefined, STATEMENT_CONSENT_VERSION)
      if (result.success) {
        setError('')
        onParsed(result) // the page opens the full-page analysis; the scan overlay stays until it does
        return
      } else {
        if (result.error_code === 'PDF_ENCRYPTED_NO_PASSWORD') setPasswordMode('has_password')
        if ((result.error_code === 'GATEWAY_TIMEOUT' || result.error_code === 'GATEWAY_ERROR') && !isRetry) {
          setScanning(false)
          return handleUpload(true)
        }
        // never show the parser's own message to customers; keep it for support
        console.warn('statement upload failed', result.error_code, result.error_message)
        setErrorCode(String(result.error_code || 'UNKNOWN'))
        setError(uploadErrorText(result.error_code))
      }
    } catch {
      setErrorCode('GATEWAY_ERROR')
      setError('The upload did not go through. Please check your connection and try again.')
    }
    setScanning(false)
  }

  return (
    <>
      {scanning && <PdfScanOverlay />}
        <div style={{ maxWidth: 760, margin: '0 auto 24px', background: 'white', borderRadius: 16, border: '0.5px solid #D6E0F5', padding: '14px 18px', boxShadow: '0 2px 12px rgba(14,55,133,0.06)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
            <div
              onDragOver={e => { e.preventDefault(); setDragging(true) }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              onClick={() => fileRef.current?.click()}
              style={{
                flex: 1, display: 'flex', alignItems: 'center', gap: 12, padding: '20px 18px', borderRadius: 12, cursor: 'pointer',
                border: `1.5px dashed ${dragging ? '#0E3785' : file ? '#00A67E' : '#C8D4E8'}`,
                background: dragging ? '#EEF3FF' : file ? '#F0FDF8' : '#F8FAFF', transition: 'all 0.2s',
              }}
            >
              <span style={{ fontSize: 20, flexShrink: 0 }}>{file ? '✅' : '📄'}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                {file ? (
                  <>
                    <div title={file.name} style={{ fontSize: 13, fontWeight: 600, color: '#00A67E', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{shortFileName(file.name)}</div>
                    <div style={{ fontSize: 11, color: '#9DAEC8' }}>{(file.size / 1024).toFixed(0)} KB · click to change</div>
                  </>
                ) : (
                  <>
                    <div style={{ fontSize: 14, fontWeight: 700, color: '#0E3785' }}>Drop your credit card statement here</div>
                    <div style={{ fontSize: 11, color: '#9DAEC8' }}>PDF · Most UAE bank statements supported</div>
                  </>
                )}
              </div>
              <button type="button" onClick={e => { e.stopPropagation(); fileRef.current?.click() }}
                style={{ flexShrink: 0, padding: '6px 14px', borderRadius: 20, border: '1.5px solid #0E3785', background: 'white', color: '#0E3785', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                Browse
              </button>
            </div>
            <input ref={fileRef} type="file" accept=".pdf" style={{ display: 'none' }} onChange={e => { const f = e.target.files?.[0]; if (f) { setFile(f); setPasswordMode(null); setPassword(''); setError(''); setErrorCode('') } }} />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
            <span style={{ fontSize: 12, color: '#5A6A85', fontWeight: 500, flexShrink: 0 }}>Password protected?</span>
            {(['none', 'has_password'] as const).map(opt => (
              <button type="button" key={opt} onClick={() => { setPasswordMode(opt); if (opt === 'none') setPassword('') }} style={{
                padding: '5px 12px', borderRadius: 20, fontSize: 12, fontWeight: 500, cursor: 'pointer',
                border: `1.5px solid ${passwordMode === opt ? '#0E3785' : '#D6E0F5'}`,
                background: passwordMode === opt ? '#EEF3FF' : 'white', color: passwordMode === opt ? '#0E3785' : '#5A6A85',
              }}>{opt === 'none' ? 'No' : 'Yes'}</button>
            ))}
            {passwordMode === 'has_password' && (
              <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                <input type={showPassword ? 'text' : 'password'} placeholder="Enter PDF password" value={password} onChange={e => setPassword(e.target.value)} autoFocus
                  style={{ padding: '5px 36px 5px 12px', border: '1.5px solid #0E3785', borderRadius: 20, fontSize: 12, outline: 'none', color: '#0D1828', minWidth: 180 }} />
                <button onClick={() => setShowPassword(v => !v)} type="button" aria-label={showPassword ? 'Hide password' : 'Show password'}
                  style={{ position: 'absolute', right: 10, background: 'none', border: 'none', cursor: 'pointer', padding: 0, lineHeight: 1, display: 'flex', alignItems: 'center' }}>
                  {showPassword ? (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5A6A85" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                      <line x1="1" y1="1" x2="23" y2="23" />
                    </svg>
                  ) : (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5A6A85" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  )}
                </button>
              </div>
            )}
          </div>

          <div style={{ marginBottom: 14, padding: '12px 14px', borderRadius: 10, background: '#F8FAFF', border: '1px solid #D6E0F5', color: '#0D1828' }}>
            <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: 'pointer', fontSize: 13, fontWeight: 600, lineHeight: 1.45 }}>
              <input type="checkbox" checked={consent} onChange={e => { setConsent(e.target.checked); if (e.target.checked) setError('') }}
                style={{ marginTop: 3, width: 16, height: 16, flexShrink: 0, accentColor: '#0E3785', cursor: 'pointer' }} />
              <span>I consent to Earnn processing my statement as described below.{' '}
                <a href="/privacy-policy" target="_blank" rel="noopener noreferrer" style={{ color: '#0E3785' }} onClick={e => e.stopPropagation()}>Privacy Policy</a>
              </span>
            </label>
            <p style={{ margin: '8px 0 0 26px', fontSize: 12, color: '#5A6A85', lineHeight: 1.5 }}>
              By uploading your statement, you consent to Earnn analysing it to provide personalised recommendations. Your statement may be further processed for quality assurance, quality improvement and model training. Your data will never be sold or shared with third parties for their own use. Your personal information will remain protected in accordance with applicable regulatory requirements.
            </p>
            <p style={{ margin: '6px 0 0 26px', fontSize: 12, color: '#5A6A85' }}>
              Questions or withdrawal: <a href="mailto:earnn.money@outlook.com" style={{ color: '#0E3785' }}>earnn.money@outlook.com</a>
            </p>
          </div>

          {error && <div style={{ background: '#FFF3F0', border: '1px solid #FFD0C8', borderRadius: 8, padding: '10px 14px', color: '#C0392B', fontSize: 13, marginBottom: 14 }}>⚠️ {error}</div>}
          {errorCode && !scanning && errorCode !== 'PDF_ENCRYPTED_NO_PASSWORD' && errorCode !== 'PDF_WRONG_PASSWORD' && (
            <UploadHelp code={errorCode} busy={scanning}
              onChooseAnother={() => fileRef.current?.click()}
              onRetry={() => handleUpload()}
              onManual={onManual} />
          )}

          <button type="button" onClick={() => handleUpload()} disabled={!uploadReady || scanning} style={{
            width: '100%', padding: '13px', fontSize: 14, fontWeight: 700, border: 'none', borderRadius: 10, transition: 'all 0.2s',
            background: uploadReady ? '#0E3785' : '#D6E0F5', color: uploadReady ? 'white' : '#9DAEC8', cursor: uploadReady ? 'pointer' : 'not-allowed',
          }}>
            {scanning ? 'Analysing your statement…' : uploadReady ? 'Analyse my spending →' : missingStep}
          </button>
        </div>
    </>
  )
}

export function StatementReview({ review, onSubmit, submitting, submitError, onBack }: {
  review: any
  onSubmit: (s: StatementSubmit) => void
  submitting: boolean
  submitError: string
  onBack: () => void   // "Upload another statement"
}) {
  const [cardInfo, setCardInfo] = useState<{ card_name: string; bank_name?: string; forex_fee_pct?: number | null } | null>(null)
  const [salary, setSalary] = useState('')
  const salaryTouchedRef = useRef(false)
  const [supported, setSupported] = useState<Record<RewardMode, Set<string>> | null>(null) // cards the simulator can compare, per view
  const [chosenMode, setChosenMode] = useState<RewardMode | null>(null) // null = follow the user's card
  // detected / manually picked current card (the old page's card picker)
  const [currentCardId, setCurrentCardId] = useState<string | null>(review.earnn_card_id || null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [reviewError, setReviewError] = useState('')
  const [askSalary, setAskSalary] = useState(false) // friendly prompt instead of an error when salary is empty
  const [pendingFocus, setPendingFocus] = useState<FocusSpend | null>(null) // the search waiting for a salary
  // no card detected: the user identifies it before any analysis is shown
  const [skippedCard, setSkippedCard] = useState(false)
  const chooseCard = (cardId: string) => {
    setCardInfo(null); setCurrentCardId(cardId); setChosenMode(null); setPickerOpen(false)
    saveStatementReview({ ...review, earnn_card_id: cardId })   // so coming back to this page does not ask again
  }

  // Prefill the salary field with the card's minimum salary requirement (dim_cards), unless the user typed their own.
  const prefillSalary = (minSalary: unknown) => {
    const v = Number(minSalary)
    if (!salaryTouchedRef.current && v > 0) setSalary(String(Math.round(v)))
  }

  // name of the detected card
  useEffect(() => {
    if (!currentCardId) return
    let live = true   // a slow answer for the previous card must not overwrite the current card's name
    fetchCardDetail(currentCardId)
      .then(d => { if (!live) return; setCardInfo({ card_name: d.card?.card_name, bank_name: d.card?.bank_name, forex_fee_pct: d.card?.forex_fee_pct ?? null }); prefillSalary(d.card?.min_salary_aed) })
      .catch(() => { /* banner falls back to the generic text */ })
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentCardId])

  useEffect(() => {
    if (supported) return
    Promise.all([listSimulatorCards('cashback'), listSimulatorCards('miles')])
      .then(([c, m]) => setSupported({ cashback: new Set(c.map(x => x.card_id)), miles: new Set(m.map(x => x.card_id)) })).catch(() => {})
  }, [supported])
  // a miles-only card starts in the miles view, so it takes part in the comparison; the user can switch
  const cardIn = (m: RewardMode) => !!currentCardId && !!supported?.[m].has(currentCardId)
  const rewardMode: RewardMode = chosenMode ?? (cardIn('miles') && !cardIn('cashback') ? 'miles' : 'cashback')
  const cardUnsupported = !!currentCardId && !!supported && !cardIn(rewardMode)

  // the focused search has no view choice: miles for a miles-only card, else cashback
  const focusMode: RewardMode = cardIn('miles') && !cardIn('cashback') ? 'miles' : 'cashback'

  const rewards = useStatementReport(review.statement_ref || null, review.transactions_raw || NO_ROWS, currentCardId)

  // the printed statement period, shown in the header
  const periodStart = parseDate(review.statement_header?.statement_start_date)
  const periodEnd = parseDate(review.statement_header?.statement_end_date)
  const periodText = periodStart && periodEnd ? `${fmtDay(periodStart)} – ${fmtDay(periodEnd)} ${periodEnd.getFullYear()}` : null

  const split = granularSplit(review.spend_summary || [])
  const total = split.reduce((s, r) => s + r.amount, 0)
  const salaryNum = parseFloat(salary) || 0

  const proceed = (salaryOverride?: number, focus?: FocusSpend | null) => {
    const salaryValue = salaryOverride ?? salaryNum
    if (total <= 0) return setReviewError('No categorised spend was found in this statement.')
    if (salaryValue <= 0) { setReviewError(''); setPendingFocus(focus ?? null); return setAskSalary(true) }
    setReviewError('')
    const mode: RewardMode = focus ? focusMode : rewardMode // "Find a card for these" covers only those purchases
    onSubmit({
      spend_summary: focus ? focus.spend_summary : (review.spend_summary as SummaryRow[]).map(r => ({
        earnn_category_granular_code: r.earnn_category_granular_code, total_spend_aed: Number(r.total_spend_aed) || 0,
      })),
      salary_aed: salaryValue,
      currentCardId: cardIn(mode) || !supported ? currentCardId : null, // a card the view does not cover is left out
      rewardMode: mode,
      focus: focus ? { amount_aed: focus.amount_aed, categories: focus.categories } : undefined,
    })
  }

  if (!currentCardId && !skippedCard) {
    return (
      <div style={{ minHeight: '50vh' }}>
        <div role="dialog" aria-modal="true" aria-label="Identify your card" style={{ position: 'fixed', inset: 0, zIndex: 900, background: 'rgba(13,24,40,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ width: '100%', maxWidth: 420, background: 'white', borderRadius: 16, padding: '24px 22px', textAlign: 'center', boxShadow: '0 12px 40px rgba(13,24,40,0.25)' }}>
            <div aria-hidden style={{ fontSize: 40 }}>💳</div>
            <h2 style={{ margin: '8px 0 6px', fontSize: 20, fontWeight: 800, color: '#0D1828' }}>We could not detect your card</h2>
            <p style={{ margin: '0 0 18px', fontSize: 14, color: '#5A6A85', lineHeight: 1.5 }}>Help us identify it, so we can work out your rewards correctly.</p>
            <button type="button" onClick={() => setPickerOpen(true)} style={{ width: '100%', padding: 13, borderRadius: 10, border: 'none', background: '#0E3785', color: 'white', fontSize: 15, fontWeight: 700, cursor: 'pointer' }}>Identify my card</button>
            <button type="button" onClick={() => setSkippedCard(true)} style={{ marginTop: 10, background: 'none', border: 'none', color: '#5A6A85', fontSize: 12, textDecoration: 'underline', cursor: 'pointer' }}>My card is not listed, show my spending only</button>
            <div><button type="button" onClick={onBack} style={{ marginTop: 6, background: 'none', border: 'none', color: '#9DAEC8', fontSize: 12, cursor: 'pointer' }}>Upload another statement</button></div>
          </div>
        </div>
        {pickerOpen && (
          <CardSelectionFlow current={[]} maxCards={1} initialBank={review.bank_code || undefined} title="Select your card"
            subtitle="Choose a bank, then pick the card this statement belongs to." confirmLabel="Use this card"
            onCancel={() => setPickerOpen(false)} onConfirm={cards => chooseCard(cards[0].earnn_card_id)} />
        )}
      </div>
    )
  }

  return (
    <>
      <style>{`
        @media (max-width: 560px) {
          .su-banner { flex-wrap: wrap; padding: 12px 14px !important; gap: 10px 12px !important; margin-bottom: 20px !important; }
          .su-banner-text { flex: 1 1 0; min-width: 0; }
          .su-banner-btn { width: 100%; }
        }
      `}</style>
    <div className="su-review" style={{ maxWidth: 1040, margin: '0 auto', padding: 'clamp(12px, 3vw, 28px) 0 40px' }}>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 16 }}>
        <button type="button" onClick={onBack}
          style={{ background: 'none', border: '1px solid #D6E0F5', borderRadius: 8, padding: '7px 16px', fontSize: 13, fontWeight: 600, color: '#5A6A85', cursor: 'pointer' }}>
          ← Upload another statement
        </button>
      </div>

      <div className="su-banner" style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 28, padding: '16px 20px', borderRadius: 12, background: '#EEF3FF', border: '1px solid #D6E0F5' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img key={currentCardId || 'none'} src={currentCardId ? getCardImageUrl(currentCardId) : '/card-dummy.svg'} onError={e => { (e.target as HTMLImageElement).src = '/card-dummy.svg' }} alt="" style={{ width: 64, height: 40, borderRadius: 6, flexShrink: 0, objectFit: 'cover' }} />
        <div className="su-banner-text" style={{ flex: 1, minWidth: 0 }}>
          {currentCardId && cardInfo ? (
            <>
              <div style={{ fontSize: 12, color: '#5A6A85', fontWeight: 600, marginBottom: 2 }}>{review.earnn_card_id === currentCardId ? (review.statement_header?.card_identification === 'inferred' ? 'WE THINK THIS IS YOUR CARD' : 'WE DETECTED YOUR CARD') : 'YOUR CARD'}</div>
              <div style={{ fontSize: 17, fontWeight: 700, color: '#0D1828' }}>{cardInfo.card_name}</div>
              {cardInfo.bank_name && <div style={{ fontSize: 13, color: '#5A6A85' }}>{cardInfo.bank_name}</div>}
            </>
          ) : currentCardId ? (
            <div style={{ fontSize: 14, color: '#5A6A85' }}>Loading your card details...</div>
          ) : (
            <>
              <div style={{ fontSize: 15, fontWeight: 700, color: '#0D1828', marginBottom: 4 }}>We couldn&apos;t identify your card</div>
              <div style={{ fontSize: 13, color: '#5A6A85' }}>Add it to see what it earned on this statement.</div>
            </>
          )}
          {periodText && <div style={{ fontSize: 12, color: '#5A6A85', marginTop: 4 }}>Statement period: {periodText}</div>}
        </div>
        <button className="su-banner-btn" type="button" onClick={() => setPickerOpen(true)}
          style={{ flexShrink: 0, padding: '9px 16px', borderRadius: 8, border: '1.5px solid #0E3785', background: 'white', color: '#0E3785', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
          {currentCardId ? 'Change card' : '+ Add card manually'}
        </button>
      </div>

      {pickerOpen && (
        <CardSelectionFlow
          current={[]}
          maxCards={1}
          initialBank={review.bank_code || undefined}
          title="Select your card"
          subtitle="Choose a bank, then pick the card this statement belongs to."
          confirmLabel="Use this card"
          onCancel={() => setPickerOpen(false)}
          onConfirm={cards => chooseCard(cards[0].earnn_card_id)}
        />
      )}

      <StatementDashboard review={review} fxFeePct={cardInfo?.forex_fee_pct ?? null} cardKnown={!!currentCardId} rewards={rewards} onPickCard={() => setPickerOpen(true)} onFindCards={focus => proceed(undefined, focus)} finding={submitting}
        salary={salaryNum} focusMode={supported ? focusMode : null} cardId={currentCardId && cardIn(focusMode) ? currentCardId : null} />

      {/* the main feature: better cards for the whole statement */}
      <section aria-label="Find better cards for all your spending" style={{ border: '2px solid #0E3785', borderRadius: 18, background: 'white', padding: 'clamp(16px, 3vw, 24px)', marginTop: 8 }}>
      <h2 style={{ margin: 0, fontSize: 'clamp(20px, 3.4vw, 26px)', fontWeight: 800, color: '#0D1828', letterSpacing: '-0.4px', textAlign: 'center' }}>
        Get more {rewardMode === 'miles' ? 'miles' : 'cashback'} from all your spending
      </h2>
      <p style={{ margin: '6px auto 18px', maxWidth: 620, fontSize: 14, color: '#5A6A85', lineHeight: 1.5, textAlign: 'center' }}>
        We check all your purchases on this statement, AED {Math.round(total).toLocaleString('en-AE')}, against UAE cards and show the best card, or set of up to three, for you.
      </p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
        <label className="sim-salary">
          <span>Monthly salary</span>
          <div>
            <b>AED</b>
            <input type="number" inputMode="numeric" min="0" step="100" placeholder="e.g. 15,000" value={salary}
              onChange={e => { salaryTouchedRef.current = true; setSalary(e.target.value) }} aria-label="Monthly salary in AED" />
          </div>
        </label>
        <div className="sim-mode sim-mode-cta" role="radiogroup" aria-label="Which rewards do you want?">
          <span>I want</span>
          {(['cashback', 'miles'] as const).map(m => (
            <button key={m} type="button" role="radio" aria-checked={rewardMode === m} className={rewardMode === m ? 'on' : ''}
              onClick={() => setChosenMode(m)}>{m === 'cashback' ? 'Cashback' : 'Miles'}</button>
          ))}
        </div>
      </div>

      {(reviewError || submitError) && <div style={{ background: '#FFF3F0', border: '1px solid #FFD0C8', borderRadius: 8, padding: '12px 16px', color: '#C0392B', fontSize: 14, marginBottom: 20 }}>⚠️ {reviewError || submitError}</div>}

      {cardUnsupported && (
        <div style={{ marginBottom: 16, padding: '10px 14px', borderRadius: 10, background: '#FFF8E6', border: '1px solid #F5DFA0', color: '#7A5B00', fontSize: 13, lineHeight: 1.45 }}>
          {cardIn(rewardMode === 'miles' ? 'cashback' : 'miles')
            ? `Your current card is compared under ${rewardMode === 'miles' ? 'Cashback' : 'Miles'}. Switch above to include it.`
            : 'We cannot compare your current card yet, so it is left out of this comparison.'}
        </div>
      )}

      <button type="button" onClick={() => proceed()} disabled={submitting} style={{
        width: '100%', padding: '18px', fontSize: 17, fontWeight: 700, border: 'none', borderRadius: 10,
        background: submitting ? '#6B8EC7' : '#0E3785', color: 'white', cursor: submitting ? 'default' : 'pointer', boxShadow: '0 6px 20px rgba(14,55,133,0.25)',
      }}>
        {submitting ? 'Finding your best cards…' : 'Find my best cards →'}
      </button>
      </section>

      {askSalary && (
        <SalaryPrompt salary={salary} setSalary={setSalary} onClose={() => setAskSalary(false)}
          onConfirm={value => { setAskSalary(false); proceed(value, pendingFocus) }} />
      )}

      <ParseDataDebug data={review} report={rewards.report}
        rewards={<RewardIntelligence state={rewards} transactions={review.transactions_raw || NO_ROWS} cardKnown={!!currentCardId} onPickCard={() => setPickerOpen(true)} />} />
    </div>
    </>
  )
}


/** Full-screen "scanning your PDF" holding screen (same animation as the old Analyse page). */
function PdfScanOverlay() {
  return (
    <div role="status" aria-live="polite" style={{ position: 'fixed', inset: 0, zIndex: 2000, background: '#07112B', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ position: 'relative', width: 160, height: 210, marginBottom: 40 }}>
        <div style={{ width: '100%', height: '100%', background: '#F0F4FF', borderRadius: 6, boxShadow: '0 8px 40px rgba(0,0,0,0.5)', overflow: 'hidden', position: 'relative' }}>
          <div style={{ position: 'absolute', top: 0, right: 0, width: 0, height: 0, borderStyle: 'solid', borderWidth: '0 28px 28px 0', borderColor: 'transparent #B8C8F0 transparent transparent' }} />
          <div style={{ position: 'absolute', top: 0, right: 0, width: 28, height: 28, background: '#8BA8D8', clipPath: 'polygon(100% 0, 100% 100%, 0 0)' }} />
          {[20, 44, 56, 68, 80, 100, 112, 124, 144, 156, 168].map((top, i) => (
            <div key={i} style={{ position: 'absolute', left: 18, right: i % 3 === 2 ? 40 : 18, top, height: 6, borderRadius: 3, background: 'rgba(14,55,133,0.15)' }} />
          ))}
          <div style={{ position: 'absolute', left: 0, right: 0, height: 3, background: 'linear-gradient(90deg, transparent 0%, #4A8EFF 20%, #A8D0FF 50%, #4A8EFF 80%, transparent 100%)', boxShadow: '0 0 12px 4px rgba(74,142,255,0.6)', animation: 'pdfScan 1.8s ease-in-out infinite' }} />
        </div>
      </div>
      <div style={{ fontSize: 20, fontWeight: 800, color: 'white', textAlign: 'center', letterSpacing: '-0.3px' }}>Analysing your statement</div>
      <div style={{ marginTop: 10, fontSize: 13, color: 'rgba(255,255,255,0.45)' }}>Reading transactions and categorising spend…</div>
      <style>{`@keyframes pdfScan { 0% { top: 0%; } 50% { top: calc(100% - 3px); } 100% { top: 0%; } }`}</style>
    </div>
  )
}
