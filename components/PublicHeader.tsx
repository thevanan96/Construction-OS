'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

type PublicNavLink = {
  label: string;
  href: string;
  cta?: boolean;
};

const baseLinks: PublicNavLink[] = [
  { label: 'Product', href: '/#product' },
  { label: 'Workflow', href: '/#workflow' },
  { label: 'Pricing', href: '/pricing' },
  { label: 'About', href: '/#about' },
  { label: 'Contact', href: '/contact' },
];

export function PublicHeader() {
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  // Close the mobile menu with Escape (focus back on the toggle) or a tap outside the header.
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setIsOpen(false);
      toggleRef.current?.focus();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!headerRef.current?.contains(event.target as Node)) setIsOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [isOpen]);
  const authLink: PublicNavLink = pathname === '/login'
    ? { label: 'Create account', href: '/signup', cta: true }
    : pathname === '/signup'
      ? { label: 'Sign in', href: '/login' }
      : { label: 'Sign in', href: '/login' };
  const links = pathname === '/login' || pathname === '/signup'
    ? [...baseLinks, authLink]
    : [...baseLinks, { label: 'Sign in', href: '/login' }, { label: 'Create account', href: '/signup', cta: true }];

  return (
    <header ref={headerRef} className="auth-topbar public-header">
      <Link href="/" className="auth-wordmark" onClick={() => setIsOpen(false)}>
        <Image src="/fieldmetrik-mark.png" alt="" width={300} height={300} priority />
        <span className="brand-wordmark" aria-label="FieldMetrik">
          <span>Field</span>
          <span className="brand-wordmark-accent">Metrik</span>
        </span>
      </Link>

      <nav className="auth-nav public-nav-desktop" aria-label="Product">
        {links.map((link) => (
          <Link key={`${link.href}-${link.label}`} href={link.href} className={link.cta ? 'auth-nav-cta' : undefined}>
            {link.label}
          </Link>
        ))}
      </nav>

      <button
        ref={toggleRef}
        type="button"
        className="public-nav-toggle"
        aria-label={isOpen ? 'Close navigation menu' : 'Open navigation menu'}
        aria-expanded={isOpen}
        aria-controls="public-nav-dropdown"
        onClick={() => setIsOpen((current) => !current)}
      >
        {isOpen ? <X size={19} aria-hidden="true" /> : <Menu size={19} aria-hidden="true" />}
        <span>Menu</span>
      </button>

      {isOpen && (
        <nav id="public-nav-dropdown" className="public-nav-dropdown" aria-label="Mobile product navigation">
          {links.map((link) => (
            <Link
              key={`${link.href}-${link.label}-mobile`}
              href={link.href}
              className={link.cta ? 'auth-nav-cta' : undefined}
              onClick={() => setIsOpen(false)}
            >
              {link.label}
            </Link>
          ))}
        </nav>
      )}
    </header>
  );
}
