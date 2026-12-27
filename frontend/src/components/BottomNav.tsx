'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AccountIcon, FilesIcon, MemoryIcon, PenIcon } from './Icons';

const TABS = [
  { href: '/chat', label: 'Coder', Icon: PenIcon },
  { href: '/code', label: 'Fichiers', Icon: FilesIcon },
  { href: '/memoire', label: 'Mémoire', Icon: MemoryIcon },
  { href: '/compte', label: 'Compte', Icon: AccountIcon },
];

export default function BottomNav() {
  const pathname = usePathname();
  return (
    <nav className="bottomnav" aria-label="Navigation principale">
      {TABS.map((tab) => {
        const active = pathname === tab.href || pathname.startsWith(`${tab.href}/`);
        const Icon = tab.Icon;
        return (
          <Link key={tab.href} href={tab.href} aria-current={active ? 'page' : undefined}>
            <Icon />
            <span>{tab.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
