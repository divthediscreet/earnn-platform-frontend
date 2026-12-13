import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Analyze Your Card Statement — earnn.money',
  description: 'Upload your UAE credit card statement to see where you are losing rewards and which card could earn you more.',
}

export default function AnalyzeStatementLayout({ children }: { children: React.ReactNode }) {
  return children
}
