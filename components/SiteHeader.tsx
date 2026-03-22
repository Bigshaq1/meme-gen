'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AuthPanel } from '@/components/AuthPanel';

export function SiteHeader() {
  const pathname = usePathname();

  return (
    <header className="site-header">
      <span className="site-header__brand">Meme</span>
      <nav className="site-header__nav" aria-label="Main">
        <Link
          href="/feed"
          className={`site-header__link${pathname === '/feed' || pathname === '/' ? ' is-active' : ''}`}
        >
          Browse
        </Link>
        <Link
          href="/create"
          className={`site-header__link${pathname === '/create' ? ' is-active' : ''}`}
        >
          Create
        </Link>
      </nav>
      <AuthPanel />
    </header>
  );
}
