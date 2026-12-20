import type { Metadata, Viewport } from 'next';
import { Inter, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';
import { AppProvider } from '@/lib/store';
import { AuthWrapper } from '@/components/AuthWrapper';
import { ConfirmHost, Toaster } from '@/components/Feedback';
import { LimitHost } from '@/components/LimitHost';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

// Headings on the public pages only (see .marketing-home in globals.css).
const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['700', '800'],
  variable: '--font-display',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'FieldMetrik — Construction attendance & salary app for Sri Lanka',
  description: 'Daily attendance, daily-wage salary, advances and payslips for Sri Lankan building contractors. Runs in your web browser, keeps working if the internet drops, free plan for one site.',
  icons: {
    icon: '/fieldmetrik-mark.png',
    shortcut: '/fieldmetrik-mark.png',
    apple: '/icons/apple-touch-icon.png',
  },
  appleWebApp: {
    capable: true,
    title: 'FieldMetrik',
    statusBarStyle: 'black',
  },
};

export const viewport: Viewport = {
  themeColor: '#0f172a',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${inter.variable} ${jakarta.variable}`}>
      <body>
        <AppProvider>
          <AuthWrapper>{children}</AuthWrapper>
          <Toaster />
          <ConfirmHost />
          <LimitHost />
        </AppProvider>
      </body>
    </html>
  );
}
