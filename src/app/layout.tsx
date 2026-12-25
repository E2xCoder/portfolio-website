import type { Metadata, Viewport } from 'next';
import { Zalando_Sans } from 'next/font/google';
import './globals.css';
import Script from 'next/script';
import { SpeedInsights } from "@vercel/speed-insights/next";

const text = Zalando_Sans({ subsets: ['latin'], axes: ['wdth'], variable: '--font-text' });

export const metadata: Metadata = {
  title: 'Emre Eren, Computer Science student in Berlin',
  description: 'Projects and skills of Emre Eren, a Computer Science student in Berlin who works on cybersecurity, cloud and AI.',
};

export const viewport: Viewport = { themeColor: '#000000' };

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={text.variable} suppressHydrationWarning>
      <body>
        <noscript>
          <style>{'.scene, .scene ~ *, [style*="opacity"] { opacity: 1 !important; transform: none !important }'}</style>
        </noscript>
        {children}
        <SpeedInsights />

        <Script
          async
          src="https://www.googletagmanager.com/gtag/js?id=G-M69F2N90WW"
        />
        <Script id="google-analytics">
          {`
            window.dataLayer = window.dataLayer || [];
            function gtag(){dataLayer.push(arguments);}
            gtag('js', new Date());
            gtag('config', 'G-M69F2N90WW');
          `}
        </Script>
      </body>
    </html>
  );
}
