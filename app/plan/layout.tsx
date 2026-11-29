import type { Metadata } from 'next';
import '@/components/plan/plan.css';

export const metadata: Metadata = {
  title: 'Plan a team party | COE',
  description: 'Brief → shortlist → your team votes anonymously → final price for your top 2.',
};

export default function PlanLayout({ children }: { children: React.ReactNode }) {
  return <div className="pp">{children}</div>;
}
