import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { StoreFooter } from '../components/StoreFooter';
import { StoreHeader } from '../components/StoreHeader';
import { useTheme } from '../lib/useTheme';

function LegalShell({ title, children }: { title: string; children: ReactNode }) {
  const { theme, setTheme } = useTheme();

  return (
    <div className="min-h-screen">
      <StoreHeader
        storeName="Silv Wears"
        cartCount={0}
        onOpenCart={() => {}}
        theme={theme}
        onSelectTheme={setTheme}
        showNavLinks={false}
      />
      <main className="sw-wrap py-10">
        <article className="mx-auto max-w-3xl space-y-5 rounded-[32px] border border-[var(--line)] bg-[var(--surface)] p-6 sm:p-10">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
            <h1 className="font-display text-3xl font-extrabold sm:text-4xl">
              {title}
            </h1>
            <Link to="/" className="sw-btn-outline text-sm no-underline">
              Back to shop
            </Link>
          </div>
          <p className="rounded-2xl bg-[var(--bg)] px-4 py-3 text-xs text-[var(--muted)]">
            Owner review notice: Please review and customize these policy terms to
            match your local business registration, delivery timelines, and
            consumer protection rules before launching live.
          </p>
          <div className="space-y-4 text-[15px] leading-relaxed text-[var(--ink)]">
            {children}
          </div>
        </article>
      </main>
      <StoreFooter storeName="Silv Wears" />
    </div>
  );
}

export function PrivacyPage() {
  return (
    <LegalShell title="Privacy Policy">
      <h2 className="font-display text-xl font-bold">1. Information We Collect</h2>
      <p>
        When you place an order with Silv Wears, we collect your name, phone
        number, email address, and any delivery or sizing notes you provide so we
        can fulfill your order and send order receipts.
      </p>
      <h2 className="font-display text-xl font-bold">2. Payments</h2>
      <p>
        Online card and bank transfer payments are processed securely by Korapay.
        Silv Wears never stores or logs your full card details or bank login
        credentials on our servers.
      </p>
      <h2 className="font-display text-xl font-bold">3. How We Use Your Data</h2>
      <p>
        We use your contact details strictly to confirm orders, coordinate
        delivery, issue receipts, and handle returns or customer support inquiries.
        We do not sell your personal information to third parties.
      </p>
      <h2 className="font-display text-xl font-bold">4. Contact &amp; Deletion Requests</h2>
      <p>
        To request a copy or deletion of your customer contact records, reach out
        via the WhatsApp contact link on our storefront.
      </p>
    </LegalShell>
  );
}

export function TermsPage() {
  return (
    <LegalShell title="Terms of Service">
      <h2 className="font-display text-xl font-bold">1. Orders &amp; Availability</h2>
      <p>
        All prices are displayed in the store&apos;s active currency and verified on
        our server at checkout. Placing an online checkout reserves your items for
        30 minutes while payment completes; unpaid reservations are automatically
        released back to inventory.
      </p>
      <h2 className="font-display text-xl font-bold">2. WhatsApp Orders</h2>
      <p>
        Orders submitted through WhatsApp receive an official order reference
        number and are held pending payment confirmation with our team.
      </p>
      <h2 className="font-display text-xl font-bold">3. Delivery</h2>
      <p>
        Estimated dispatch and delivery windows will be confirmed after payment is
        verified. Please double-check your phone number and delivery notes at
        checkout.
      </p>
    </LegalShell>
  );
}

export function RefundsPage() {
  return (
    <LegalShell title="Refund &amp; Return Policy">
      <h2 className="font-display text-xl font-bold">1. Eligible Returns</h2>
      <p>
        Unworn, unwashed clothing and accessories with original tags may be
        returned or exchanged within 7 days of delivery. Contact us with your
        order number (e.g., SW-0001) to arrange an exchange or refund.
      </p>
      <h2 className="font-display text-xl font-bold">2. Refund Processing</h2>
      <p>
        Approved refunds for Korapay orders are issued back to the original
        payment method or via bank transfer within 5–7 business days and recorded
        on your order receipt.
      </p>
      <h2 className="font-display text-xl font-bold">3. Order Cancellations</h2>
      <p>
        Orders cancelled prior to dispatch are restocked immediately and refunded
        in full if payment has already settled.
      </p>
    </LegalShell>
  );
}
