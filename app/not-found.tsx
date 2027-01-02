import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#111214] px-6 text-center text-[#f1f2f5]">
      <p className="font-mono text-xs uppercase tracking-[0.18em] text-[#e5a13d]">
        404 · Not Found
      </p>
      <h1 className="mt-3 font-display text-3xl font-bold tracking-tight">
        Page not found
      </h1>
      <p className="mt-2 max-w-md text-sm text-[#a0a6b3]">
        The page you requested does not exist in Fret &amp; Ivory.
      </p>
      <Link
        href="/"
        className="mt-6 inline-flex h-10 items-center rounded-lg bg-[#e5a13d] px-5 text-sm font-semibold text-[#111214] transition-opacity hover:opacity-90"
      >
        Back to Studio
      </Link>
    </main>
  );
}
