// Hands the parsed statement from the upload step (/analyse) to the full-page analysis (/analyse/statement).
// sessionStorage: it lives only for this browser tab and is cleared when the user goes back to upload another.

const KEY = 'earnn_statement_review'

export function saveStatementReview(review: unknown) {
  try { sessionStorage.setItem(KEY, JSON.stringify(review)) } catch { /* storage full or blocked: the page then sends the user back to upload */ }
}

export function loadStatementReview(): Record<string, unknown> | null {
  try {
    const raw = sessionStorage.getItem(KEY)
    return raw ? JSON.parse(raw) : null
  } catch { return null }
}

export function clearStatementReview() {
  try { sessionStorage.removeItem(KEY) } catch { /* ignore */ }
}
