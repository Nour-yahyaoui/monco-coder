'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  { href: '/chat', glyph: '✎', label: 'Coder' },
  { href: '/code', glyph: '❰❱', label: 'Fichiers' },
  { href: '/memoire', glyph: '☰', label: 'Mémoire' },
  { href: '/compte', glyph: '◉', label: 'Compte' },
];

export default function BottomNav() {
  const pathname = usePathname();
  return (
    <nav className="bottomnav" aria-label="Navigation principale">
      {TABS.map((tab) => {
        const active = pathname === tab.href || pathname.startsWith(`${tab.href}/`);
        return (
          <Link key={tab.href} href={tab.href} aria-current={active ? 'page' : undefined}>
            <span className="glyph" aria-hidden="true">
              {tab.glyph}
            </span>
            <span>{tab.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
