import Link from 'next/link';

export const metadata = {
  title: 'Page not found',
  description: 'This page doesn’t exist.',
  robots: { index: false },
};

export default function NotFound() {
  return (
    <section className="empty miss">
      <h1 className="big">Page not found</h1>
      <p>This jersey or page isn’t on the site. Try the shop or message us on WhatsApp.</p>
      <div className="ctas">
        <Link className="btn btn-gold" href="/jerseys/">
          Shop jerseys
        </Link>
        <Link className="btn btn-line" href="/">
          Back home
        </Link>
      </div>
    </section>
  );
}