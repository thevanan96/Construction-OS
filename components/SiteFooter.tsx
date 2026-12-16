import Link from 'next/link';

/** Footer for public pages. Paddle's domain review needs pricing and the legal pages linked here. */
export function SiteFooter() {
    return (
        <footer className="about-footer site-footer">
            <span>© 2026 FieldMetrik by JTK LABS. All rights reserved.</span>
            <nav aria-label="Legal and company">
                <Link href="/pricing">Pricing</Link>
                <Link href="/terms">Terms</Link>
                <Link href="/privacy">Privacy</Link>
                <Link href="/refund">Refunds</Link>
                <Link href="/contact">Contact</Link>
            </nav>
        </footer>
    );
}
