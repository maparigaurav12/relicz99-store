import { Providers } from '@/components/Providers';
import { ShopChrome } from '@/components/ShopChrome';
import { JsonLd } from '@/components/JsonLd';
import type { Metadata } from 'next';
import Script from 'next/script';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL('https://relicz99.com'),
  title: {
    default: 'Football, Cricket and F1 Jerseys Online | Relicz99',
    template: '%s | Relicz99',
  },
  description:
    'Shop Player Version club, India cricket and Mercedes F1 jerseys from ₹1,199. Sizes S to XXL. Choose your jersey and order on WhatsApp.',
  openGraph: {
    siteName: 'Relicz99',
    locale: 'en_IN',
    type: 'website',
    images: [{ url: '/assets/share.jpg' }],
  },
  twitter: { card: 'summary_large_image' },
  themeColor: '#100f0d',
  icons: {
    icon: '/assets/icon.svg',
    apple: '/assets/icon-180.png',
  },
};

const orgLd = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  '@id': 'https://relicz99.com/#store',
  name: 'Relicz99',
  url: 'https://relicz99.com/',
  logo: 'https://relicz99.com/assets/icon-180.png',
  sameAs: ['https://www.instagram.com/relicz99goa'],
  contactPoint: { '@type': 'ContactPoint', contactType: 'sales', telephone: '+917057059903' },
};

const siteLd = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: 'Relicz99',
  url: 'https://relicz99.com/',
  potentialAction: {
    '@type': 'SearchAction',
    target: 'https://relicz99.com/jerseys/?q={search_term_string}',
    'query-input': 'required name=search_term_string',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <head>
        <link rel="preload" href="/assets/fonts/archivo.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://api.exeqra.com" crossOrigin="anonymous" />
        <JsonLd data={[orgLd, siteLd]} />
      </head>
      <body>
        <Script src="https://www.googletagmanager.com/gtag/js?id=G-LD9JK6QHVY" strategy="afterInteractive" />
        <Script id="ga4" strategy="afterInteractive">{`
          window.dataLayer=window.dataLayer||[];
          function gtag(){dataLayer.push(arguments);}
          gtag('js',new Date());
          gtag('config','G-LD9JK6QHVY');
        `}</Script>
        <Providers>
          <ShopChrome>
            <main id="main">{children}</main>
          </ShopChrome>
        </Providers>
      </body>
    </html>
  );
}