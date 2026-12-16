import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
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

export const metadata: Metadata = {
  title: 'FieldMetrik — Construction attendance & salary app for Sri Lanka',
  description: 'Daily attendance, daily-wage salary, advances and payslips for Sri Lankan building contractors. Mark your whole gang in seconds, works offline, free during early access.',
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
    <html lang="en" className={inter.variable}>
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
