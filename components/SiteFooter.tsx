import Link from 'next/link';

const WHATSAPP_URL = 'https://wa.me/94756999010';

/** Footer for public pages. Paddle's domain review needs pricing and the legal pages linked here. */
export function SiteFooter() {
    return (
        <footer className="about-footer site-footer">
            <div className="site-footer-about">
                <span>
                    © 2026 FieldMetrik by{' '}
                    <a href="https://jtklabs.net" target="_blank" rel="noreferrer">JTK LABS</a>
                </span>
                <span className="site-footer-contact">
                    <a href="mailto:info@jtklabs.net">info@jtklabs.net</a>
                    <a href={WHATSAPP_URL} target="_blank" rel="noreferrer">WhatsApp +94 75 699 9010</a>
                </span>
            </div>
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
