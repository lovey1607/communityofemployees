// ============================================================
// app/layout.tsx — Global root layout
// Global Toast container and theme injection without hardcoded global nav.
// Navigation is strictly isolated per role layout.
// ============================================================

import type { Metadata } from 'next';
import './globals.css';
import { ThemeProvider } from '@/components/ThemeProvider';
import { ToastContainer } from '@/components/ui/ToastNotification';
import { AuthModal } from '@/components/auth/AuthModal';
import { SessionProvider } from '@/components/SessionProvider';

export const metadata: Metadata = {
  title: 'Plan your team party in Gurgaon — team votes, all-inclusive prices | COE',
  description:
    'Got handed the team party? Brief once, shortlist venues near your office, let your team vote anonymously, and get the final all-inclusive price for your top 2. Free for teams.',
  keywords: 'team party Gurgaon, office party venues, corporate party package, team outing Gurgaon, Cyber City party',
  openGraph: {
    title: 'Plan your team party in Gurgaon | COE',
    description: 'Shortlist → your team votes → final price for your top 2.',
    type: 'website',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta name="theme-color" content="#FFF7EC" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,700;12..96,800&family=Inter:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <ThemeProvider>
          <SessionProvider />
          {children}
          <ToastContainer />
          <AuthModal />
        </ThemeProvider>
      </body>
    </html>
  );
}
