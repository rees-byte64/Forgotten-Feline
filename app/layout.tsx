import type { Metadata, Viewport } from 'next';
import { Fraunces, Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const fraunces = Fraunces({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-display',
  display: 'swap',
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['500', '600'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Forgotten Feline',
  description:
    'A 3D isometric survival stealth game about a black stray cat navigating a rain-soaked Nova Scotia harbour town.',
  openGraph: {
    title: 'Forgotten Feline',
    description:
      'A 3D isometric survival stealth game about a black stray cat navigating a rain-soaked Nova Scotia harbour town.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Forgotten Feline',
    description:
      'A 3D isometric survival stealth game about a black stray cat navigating a rain-soaked Nova Scotia harbour town.',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${fraunces.variable} ${plusJakartaSans.variable} ${jetbrainsMono.variable}`}
    >
      <body
        suppressHydrationWarning
        data-state="title"
        className="bg-[#0e1624] text-[#f2ede4] antialiased overflow-hidden select-none touch-none font-sans"
      >
        {children}
      </body>
    </html>
  );
}
