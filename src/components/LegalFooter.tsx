import Link from 'next/link';

interface LegalFooterProps {
  activePage?: 'privacy' | 'terms';
  showHomeLink?: boolean;
  maxWidthClass?: string;
  appName?: string;
  tagline?: string;
}

/**
 * Shared legal navigation footer linking to Privacy Policy and Terms of Service.
 */
export function LegalFooter({
  activePage,
  showHomeLink = false,
  maxWidthClass = 'max-w-4xl',
  appName = 'PulseRoom',
  tagline = 'Live Interactive Classroom',
}: LegalFooterProps) {
  return (
    <footer className="mt-auto border-t border-[var(--border-subtle)] bg-[var(--surface)]/60 py-4 px-4 sm:px-6">
      <div
        className={`mx-auto ${maxWidthClass} flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[var(--text-secondary)]`}
      >
        <span>
          {appName} · {tagline}
        </span>
        <nav aria-label="Legal links" className="flex items-center gap-4">
          {showHomeLink && (
            <Link
              href="/"
              className="hover:text-[var(--text-primary)] underline-offset-4 hover:underline"
            >
              Home
            </Link>
          )}
          <Link
            href="/privacy"
            className={`underline-offset-4 hover:underline ${
              activePage === 'privacy'
                ? 'font-semibold text-[var(--text-primary)] underline'
                : 'hover:text-[var(--text-primary)]'
            }`}
          >
            Privacy Policy
          </Link>
          <Link
            href="/terms"
            className={`underline-offset-4 hover:underline ${
              activePage === 'terms'
                ? 'font-semibold text-[var(--text-primary)] underline'
                : 'hover:text-[var(--text-primary)]'
            }`}
          >
            Terms of Service
          </Link>
        </nav>
      </div>
    </footer>
  );
}
