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
  { label: 'Pricing', href: '/#pricing' },
  { label: 'FAQ', href: '/#faq' },
  { label: 'Contact', href: '/contact' },
];

const signIn: PublicNavLink = { label: 'Sign in', href: '/login' };
const startFree: PublicNavLink = { label: 'Start free', href: '/signup', cta: true };

export function PublicHeader() {
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  // One label for signing up everywhere ("Start free"); hide the link to the page you're on.
  const authLinks = pathname === '/login' ? [startFree] : pathname === '/signup' ? [signIn] : [signIn, startFree];
  const links = [...baseLinks, ...authLinks];
  const activeHref = useActiveSection(pathname);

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
          <Link
            key={`${link.href}-${link.label}`}
            href={link.href}
            className={link.cta ? 'auth-nav-cta' : undefined}
            aria-current={pathname === link.href ? 'page' : activeHref === link.href ? 'true' : undefined}
          >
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
              aria-current={pathname === link.href ? 'page' : undefined}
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

/** On the home page, the nav link ('/#product' etc.) of the section in the middle of the screen. */
function useActiveSection(pathname: string) {
  const [active, setActive] = useState<string | null>(null);

  useEffect(() => {
    if (pathname !== '/') return;
    const sections = ['top', 'product', 'pricing', 'faq']
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null);
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActive(entry.target.id === 'top' ? null : `/#${entry.target.id}`);
        }
      },
      { rootMargin: '-45% 0px -50% 0px' },
    );
    sections.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [pathname]);

  return pathname === '/' ? active : null;
}
