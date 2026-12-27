import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Help',
  description: 'How to order, sizes, delivery, privacy and about Relicz99.',
  alternates: { canonical: 'https://relicz99.com/help/' },
};

export default function HelpPage() {
  return (
    <article className="help">
      <h1 className="big">Help</h1>
      <section id="ordering">
        <h2>How to order</h2>
        <p>Pick a jersey and size, then use Order on WhatsApp. Your message is typed for you — send it and we confirm availability and delivery on WhatsApp.</p>
      </section>
      <section id="versions-explained">
        <h2>Player vs Fan Version</h2>
        <p>Relicz99 specialises in Player Version jerseys: generally slimmer and more athletic than Fan Versions. Fit varies by manufacturer and season.</p>
      </section>
      <section id="sizing">
        <h2>Sizes</h2>
        <p>Most jerseys are listed in S to XXL. Use the size guide on any product page or message us your measurements on WhatsApp.</p>
      </section>
      <section id="delivery">
        <h2>Delivery and returns</h2>
        <p>Nothing is charged on this website. Ask us on WhatsApp for delivery time and cost to your PIN code, and check return terms before you confirm.</p>
      </section>
      <section id="privacy">
        <h2>Privacy</h2>
        <p>
          This website uses Google Analytics 4 to understand page visits and shopping activity, like product views, bag actions and WhatsApp enquiries. There are no ad-retargeting pixels. Hosting runs on Vercel; their infrastructure may process standard web server logs when you load pages.
        </p>
        <p>
          Your bag, saved jerseys and coupon codes are kept in your browser. If you sign in, Firebase authenticates you and our store server can keep your profile, orders and reviews. Message us on WhatsApp to request deletion.
        </p>
        <p>
          <Link href="/account/">Account page</Link>
        </p>
      </section>
      <section id="about">
        <h2>About Relicz99</h2>
        <p>Player Version football, cricket and Formula 1 jerseys, ordered directly on WhatsApp from Goa, India.</p>
      </section>
    </article>
  );
}