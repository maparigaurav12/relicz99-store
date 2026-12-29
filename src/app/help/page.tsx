import { HelpSizeGuideOpen } from '@/components/HelpSizeGuideOpen';
import { JsonLd } from '@/components/JsonLd';
import type { Metadata } from 'next';
import Link from 'next/link';

const faqLd = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: [
    {
      '@type': 'Question',
      name: 'How do I order?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Open a jersey, pick your size and quantity, then press Order now. If you’re not signed in, you can share your name and WhatsApp number or continue as a guest. WhatsApp opens with your order typed out. Send the message and we reply there.',
      },
    },
    {
      '@type': 'Question',
      name: 'Can I order more than one jersey?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Yes. Press Add to bag on each one, then open your bag and send everything in one WhatsApp message.',
      },
    },
    {
      '@type': 'Question',
      name: 'Is my order confirmed when WhatsApp opens?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'No. Your order is confirmed only after you send the message and we reply to confirm availability.',
      },
    },
    {
      '@type': 'Question',
      name: 'How do I pay?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'This website doesn’t take payments. Ask us about payment options on WhatsApp.',
      },
    },
    {
      '@type': 'Question',
      name: 'How much do jerseys cost?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Football jerseys are ₹1,199. Cricket jerseys are ₹1,199. Formula 1 jerseys are ₹1,999.',
      },
    },
    {
      '@type': 'Question',
      name: 'Can you get a jersey that isn’t listed?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Ask us. Send the team, player or design on WhatsApp and we’ll help you find it.',
      },
    },
    {
      '@type': 'Question',
      name: 'Which sizes do you list?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'S, M, L, XL and XXL.',
      },
    },
    {
      '@type': 'Question',
      name: 'How do Player Version jerseys fit?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'They generally have a slimmer, athletic fit. If you like a more relaxed fit, consider sizing up. Fit varies by manufacturer, season and model.',
      },
    },
    {
      '@type': 'Question',
      name: 'How do I choose?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Lay a shirt that fits you flat and measure it from armpit to armpit and from collar to hem. Send us those two numbers and we’ll tell you which size to pick.',
      },
    },
    {
      '@type': 'Question',
      name: 'How long does delivery take, and what does it cost?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Send us your PIN code on WhatsApp and ask for the time and charge before you confirm.',
      },
    },
    {
      '@type': 'Question',
      name: 'Can I return or exchange a jersey?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Ask us for the return and exchange terms on WhatsApp before you confirm your order.',
      },
    },
  ],
};

const crumbsLd = {
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://relicz99.com/' },
    { '@type': 'ListItem', position: 2, name: 'Help', item: 'https://relicz99.com/help/' },
  ],
};

export const metadata: Metadata = {
  title: 'Ordering, Sizes and Delivery Help',
  description:
    'How to order a jersey from Relicz99 on WhatsApp, how to choose your size, and how to ask about delivery and returns.',
  alternates: { canonical: 'https://relicz99.com/help/' },
  openGraph: {
    title: 'Ordering, Sizes and Delivery Help | Relicz99',
    description:
      'How to order a jersey from Relicz99 on WhatsApp, how to choose your size, and how to ask about delivery and returns.',
    url: 'https://relicz99.com/help/',
  },
};

export default function HelpPage() {
  return (
    <>
      <JsonLd data={[faqLd, crumbsLd]} />
      <div className="list-top">
        <div className="list-title">
          <nav className="crumbs" aria-label="Breadcrumb">
            <ol>
              <li>
                <Link href="/">Home</Link>
              </li>
              <li>
                <span aria-current="page">Help</span>
              </li>
            </ol>
          </nav>
          <h1 className="big">Help</h1>
          <p>Ordering, sizes, delivery and what Player Version means.</p>
        </div>
      </div>
      <div className="help">
        <nav className="chips strip" aria-label="Help topics">
          <a className="chip" href="#ordering">
            Ordering
          </a>
          <a className="chip" href="#sizing">
            Sizes
          </a>
          <a className="chip" href="#delivery">
            Delivery and returns
          </a>
          <a className="chip" href="#versions-explained">
            Player vs Fan Version
          </a>
          <a className="chip" href="#privacy">
            Privacy
          </a>
          <a className="chip" href="#about">
            About
          </a>
        </nav>
        <section id="ordering">
          <h2>Ordering</h2>
          <div>
            <h3>How do I order?</h3>
            <p>
              Open a jersey, pick your size and quantity, then press Order now. If you’re not signed in, you can share
              your name and WhatsApp number or continue as a guest. WhatsApp opens with your order typed out. Send the
              message and we reply there.
            </p>
            <h3>Can I order more than one jersey?</h3>
            <p>Yes. Press Add to bag on each one, then open your bag and send everything in one WhatsApp message.</p>
            <h3>Is my order confirmed when WhatsApp opens?</h3>
            <p>No. Your order is confirmed only after you send the message and we reply to confirm availability.</p>
            <h3>How do I pay?</h3>
            <p>This website doesn’t take payments. Ask us about payment options on WhatsApp.</p>
            <h3>How much do jerseys cost?</h3>
            <p>
              Football jerseys are <span data-prices="Football">₹1,199</span>. Cricket jerseys are{' '}
              <span data-prices="Cricket">₹1,199</span>. Formula 1 jerseys are{' '}
              <span data-prices="Formula 1">₹1,999</span>.
            </p>
            <h3>Can you get a jersey that isn’t listed?</h3>
            <p>Ask us. Send the team, player or design on WhatsApp and we’ll help you find it.</p>
          </div>
        </section>
        <section id="sizing">
          <h2>Sizes</h2>
          <div>
            <h3>Which sizes do you list?</h3>
            <p>S, M, L, XL and XXL.</p>
            <h3>How do Player Version jerseys fit?</h3>
            <p>
              They generally have a slimmer, athletic fit. If you like a more relaxed fit, consider sizing up. Fit varies
              by manufacturer, season and model.
            </p>
            <h3>How do I choose?</h3>
            <p>
              Lay a shirt that fits you flat and measure it from armpit to armpit and from collar to hem. Send us those
              two numbers and we’ll tell you which size to pick.
            </p>
            <HelpSizeGuideOpen />
          </div>
        </section>
        <section id="delivery">
          <h2>Delivery and returns</h2>
          <div>
            <h3>How long does delivery take, and what does it cost?</h3>
            <p>Send us your PIN code on WhatsApp and ask for the time and charge before you confirm.</p>
            <h3>Can I return or exchange a jersey?</h3>
            <p>Ask us for the return and exchange terms on WhatsApp before you confirm your order.</p>
          </div>
        </section>
        <section id="versions-explained">
          <h2>Player vs Fan Version</h2>
          <div className="wide">
            <div className="versus">
              <div className="versus-col player">
                <h3>Player Version</h3>
                <svg className="fit-shape" viewBox="0 0 200 180" aria-hidden="true">
                  <path d="M76 14 42 28 22 74l24 12 13-20c4 26 6 48 2 104h78c-4-56-2-78 2-104l13 20 24-12-20-46-34-14c-10 13-38 13-48 0Z" />
                </svg>
                <dl>
                  <div>
                    <dt>Fit</dt>
                    <dd>Slimmer and athletic, designed around an athletic silhouette.</dd>
                  </div>
                  <div>
                    <dt>Build</dt>
                    <dd>Lightweight, performance-oriented construction.</dd>
                  </div>
                  <div>
                    <dt>Design</dt>
                    <dd>Match-inspired design and detailing.</dd>
                  </div>
                </dl>
              </div>
              <div className="versus-col fan">
                <h3>Fan Version</h3>
                <svg className="fit-shape" viewBox="0 0 200 180" aria-hidden="true">
                  <path d="M74 14 34 28 6 82l28 16 14-20v92h104V78l14 20 28-16-28-54-40-14c-10 13-42 13-52 0Z" />
                </svg>
                <dl>
                  <div>
                    <dt>Fit</dt>
                    <dd>Generally more relaxed.</dd>
                  </div>
                  <div>
                    <dt>Build</dt>
                    <dd>Typically different fabric and construction.</dd>
                  </div>
                  <div>
                    <dt>Design</dt>
                    <dd>Made mainly for supporters and everyday wear.</dd>
                  </div>
                </dl>
              </div>
            </div>
            <div className="versus-note">
              <p>These are general differences. Specifications vary by manufacturer, season and model.</p>
              <p>
                <strong>Player Version describes a style of jersey, not who made it.</strong> Some are authenticated by
                the manufacturer. Others are made independently and inspired by the Player Version design. Ask us which
                applies before you order.
              </p>
            </div>
          </div>
        </section>
        <section id="privacy">
          <h2>Privacy</h2>
          <div>
            <p>
              This website uses Google Analytics 4 to understand page visits and shopping activity, like product views,
              bag actions and WhatsApp enquiries. There are no ad-retargeting pixels. Your bag, saved jerseys, recently
              viewed jerseys, codes and the orders you open in WhatsApp are kept in your own browser. We can’t see them.
              You can delete them on the <Link href="/account/">account page</Link>.
            </p>
            <p>To show current prices, stock and reviews, pages ask our store server for them. A search or filter you use is part of that request.</p>
            <p>
              If you arrive from a friend’s or creator’s link, its code is kept for 30 days and added to the WhatsApp
              message you send. You can remove it in your bag.
            </p>
            <p>
              If you share your name, WhatsApp number or email before opening WhatsApp, we store those details with the
              enquiry so we can help with your order. They are unverified until you message us. If you continue as a
              guest, we keep only an anonymous browser session for that enquiry. If you add your name or PIN code to a
              WhatsApp message, they also go into the message you choose to send. WhatsApp and Instagram handle your
              messages under their own privacy policies.
            </p>
            <p>The site is hosted on Vercel, which logs visitors’ IP addresses for security.</p>
          </div>
        </section>
        <section id="about">
          <h2>About</h2>
          <div>
            <p>
              Relicz99 specialises in Player Version jerseys: football clubs, India cricket and Formula 1. Every order
              is a conversation with the store on WhatsApp.
            </p>
            <p>
              <a
                href="https://wa.me/917057059903?text=Hi!%20I%20have%20a%20question%20about%20your%20jerseys."
                target="_blank"
                rel="noopener"
              >
                WhatsApp +91 70570 59903
              </a>
              <br />
              <a href="https://www.instagram.com/relicz99goa" target="_blank" rel="noopener">
                Instagram @relicz99goa
              </a>
            </p>
          </div>
        </section>
      </div>
    </>
  );
}