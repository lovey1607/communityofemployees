import type { Metadata, Viewport } from 'next';
import '@/components/plan/plan.css';

export const metadata: Metadata = {
  title: 'Vote for the team party | COE',
  description: 'Anonymous, 30 seconds. Pick the venue, food and drinks.',
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#FFF7EC' };

export default function VoteLayout({ children }: { children: React.ReactNode }) {
  return children;
}
