'use client';

import Link from 'next/link';
import ThemeToggle from './ThemeToggle';

export default function TopBar({ title, children }: { title?: string; children?: React.ReactNode }) {
  return (
    <header className="topbar">
      <Link href="/chat" className="wordmark" aria-label="Monco Coder, accueil">
        <span>Monco Coder</span>
        <span className="stroke" aria-hidden="true" />
      </Link>
      {title ? <span className="label">{title}</span> : null}
      <span className="spacer" />
      {children}
      <ThemeToggle />
    </header>
  );
}
