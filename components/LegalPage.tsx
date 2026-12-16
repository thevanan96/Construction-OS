import type { ReactNode } from 'react';
import { PublicHeader } from '@/components/PublicHeader';
import { SiteFooter } from '@/components/SiteFooter';

export const LEGAL_ENTITY = 'JTK LABS (Private) Limited';
export const LEGAL_EMAIL = 'info@jtklabs.net';
export const LEGAL_UPDATED = '15 December 2026';

export function LegalPage({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
    return (
        <div className="auth-landing legal-page">
            <PublicHeader />
            <main className="legal-shell">
                <article className="legal-article">
                    <header>
                        <span className="page-kicker">Last updated {LEGAL_UPDATED}</span>
                        <h1>{title}</h1>
                        <p className="legal-intro">{intro}</p>
                    </header>
                    {children}
                </article>
            </main>
            <SiteFooter />
        </div>
    );
}
