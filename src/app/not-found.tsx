import Link from 'next/link';

export const metadata = {
  title: 'Page not found',
  description: 'This page doesn’t exist.',
  robots: { index: false },
  openGraph: {
    title: 'Page not found | Relicz99',
    description: 'This page doesn’t exist.',
    url: 'https://relicz99.com/404.html',
  },
};

export default function NotFound() {
  return (
    <div className="lost">
      <h1 className="big">That page isn’t here</h1>
      <p>The jersey may have moved. Search for your team or see everything we list.</p>
      <div className="ctas">
        <Link className="btn" href="/jerseys/">
          Shop jerseys
        </Link>
        <Link className="btn btn-line" role="button" data-open="search" href="/jerseys/">
          Search
        </Link>
      </div>
    </div>
  );
}