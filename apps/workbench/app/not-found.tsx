import Link from "next/link";

export default function NotFound() {
  return (
    <main className="min-h-screen bg-bg-primary px-6 py-16 text-text-secondary">
      <div className="mx-auto flex max-w-content flex-col items-center justify-center rounded-lg border border-border-subtle bg-bg-surface/70 bg-panel p-10 text-center shadow-card">
        <p className="section-label">NOT FOUND</p>
        <p className="mt-4 font-display text-[72px] leading-none text-text-primary">404</p>
        <h1 className="mt-3 text-2xl font-semibold text-text-primary">Session not available</h1>
        <p className="mt-2 max-w-[460px] text-sm text-text-secondary">
          The requested session could not be loaded from available analysis reports.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex items-center gap-2 rounded-full border border-border-focus bg-bg-elevated/70 px-4 py-2 text-xs uppercase tracking-[0.18em] text-text-primary shadow-glow transition hover:-translate-y-[1px] hover:bg-bg-elevated"
        >
          ← Back to overview
        </Link>
      </div>
    </main>
  );
}
