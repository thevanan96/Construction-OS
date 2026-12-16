import type { Metadata } from 'next';
import Link from 'next/link';
import { LEGAL_EMAIL, LEGAL_ENTITY, LegalPage } from '@/components/LegalPage';

export const metadata: Metadata = {
  title: 'Privacy Policy — FieldMetrik',
  description: 'How FieldMetrik collects, uses and protects personal data.',
};

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      intro={`This policy explains what personal data ${LEGAL_ENTITY} ("JTK LABS", "we") handles when you use FieldMetrik, why, and the choices you have.`}
    >
      <h2>1. Two kinds of data</h2>
      <p>
        <strong>Account data</strong> is about you, the account holder: your name, email address, company name and
        password (stored only as a secure hash by our authentication provider). For this data we decide how it is used.
      </p>
      <p>
        <strong>Workspace data</strong> is what you enter about your business and workers: worker names, roles, phone
        numbers, NIC numbers, photos, daily rates, attendance, payments, site expenses, materials and receipts. You decide
        what to record and why; we process it only on your instructions, to run FieldMetrik for you.
      </p>

      <h2>2. What we use data for</h2>
      <ul>
        <li>To provide the service: sign-in, storing and syncing your records, reports and payslips.</li>
        <li>To manage your plan and billing, including the limits of your plan.</li>
        <li>To support you when you contact us by email or WhatsApp.</li>
        <li>To send essential messages such as password resets, billing notices and important changes.</li>
        <li>To keep the service secure and fix problems.</li>
      </ul>
      <p>We do not sell personal data and we do not use workspace data for advertising.</p>

      <h2>3. Payments</h2>
      <p>
        Paid plans are sold by Paddle.com, our reseller and Merchant of Record. Paddle collects your card or other payment
        details directly; we never see or store them. Paddle tells us your customer and subscription identifiers, plan,
        status and billing dates so we can apply your plan. Paddle&apos;s own privacy notice covers the data it collects.
      </p>

      <h2>4. Service providers</h2>
      <p>We use trusted providers to run FieldMetrik, under contracts that protect the data:</p>
      <ul>
        <li>Supabase: database, file storage and sign-in.</li>
        <li>Vercel: web hosting.</li>
        <li>Paddle: checkout, payments, invoices and tax.</li>
      </ul>
      <p>
        These providers may store data outside Sri Lanka. Where they do, we rely on their contractual and security
        safeguards for international transfers.
      </p>

      <h2>5. Cookies and local storage</h2>
      <p>
        FieldMetrik uses only what is needed to work: your sign-in session and, so the app works offline on site, a local
        copy of changes waiting to sync. We do not use advertising or tracking cookies. Paddle&apos;s checkout may set its
        own cookies to process a payment securely.
      </p>

      <h2>6. How long we keep data</h2>
      <p>
        We keep your data while your account is open, including after a downgrade or failed payment. You can delete
        individual records, all workspace data, or your whole account from Settings. When you delete your account we
        remove its data from our live systems, and it is removed from backups as they roll over. Paddle keeps billing
        records for as long as tax law requires.
      </p>

      <h2>7. Security</h2>
      <p>
        Data is encrypted in transit, each company&apos;s records are isolated at the database level, and photos and
        receipts are stored privately and shown only through short-lived links.
      </p>

      <h2>8. Your rights</h2>
      <p>
        Under Sri Lanka&apos;s Personal Data Protection Act and similar laws you may ask to access, correct or delete your
        personal data, or object to how it is used. Email <a href={`mailto:${LEGAL_EMAIL}`}>{LEGAL_EMAIL}</a>. If you are a
        worker whose details were entered by your employer, please contact your employer first; we will help them respond.
      </p>

      <h2>9. Children</h2>
      <p>FieldMetrik is a business tool and is not meant for children under 18.</p>

      <h2>10. Changes</h2>
      <p>
        We will update this page when our practices change and email account owners about significant changes. The date
        at the top shows the latest version.
      </p>

      <h2>11. Contact</h2>
      <p>
        {LEGAL_ENTITY}, Sri Lanka. Email <a href={`mailto:${LEGAL_EMAIL}`}>{LEGAL_EMAIL}</a>, or see our{' '}
        <Link href="/contact">contact page</Link>.
      </p>
    </LegalPage>
  );
}
