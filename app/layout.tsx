import type { Metadata } from 'next';
import { Outfit, DM_Sans, IBM_Plex_Mono } from 'next/font/google';
import './globals.css';

const outfit = Outfit({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-outfit',
  display: 'swap',
});

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-dm-sans',
  display: 'swap',
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-ibm-plex-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Fret & Ivory — Real-Time Chord Indicator & Audio Analyzer',
  description:
    'Interactive real-time guitar and piano chord indicator with audio playback feedback, chord progression builder, and automatic audio import chord detection.',
  openGraph: {
    title: 'Fret & Ivory — Real-Time Chord Indicator & Audio Analyzer',
    description:
      'Interactive real-time guitar and piano chord indicator with audio playback feedback, chord progression builder, and automatic audio import chord detection.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Fret & Ivory — Real-Time Chord Indicator & Audio Analyzer',
    description:
      'Interactive real-time guitar and piano chord indicator with audio playback feedback, chord progression builder, and automatic audio import chord detection.',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${outfit.variable} ${dmSans.variable} ${ibmPlexMono.variable}`}
    >
      <body className="min-h-screen bg-[#111214] text-[#f1f2f5] font-sans antialiased" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
