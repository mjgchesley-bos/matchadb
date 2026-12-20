import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LegalPage } from "@/components/LegalPage";
import Link from "@/i18n/Link";
import { isLocale, type Locale } from "@/i18n/config";
import { CONTACT_EMAIL } from "@/lib/site";

// For cafés: how quotes, samples and orders with a wholesaler work. Not indexed and not in the sitemap until ordering is switched on;
// it is linked only from the signed-in Orders page.
export const metadata: Metadata = {
  title: "How ordering works",
  description: "How a café asks a wholesaler for a quote or sample, accepts a quote, pays and receives an order on MatchaDB.",
  robots: { index: false, follow: false },
};

export default async function HowOrderingWorksPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang: raw } = await params;
  if (!isLocale(raw)) notFound();
  const lang: Locale = raw;
  return (
    <LegalPage lang={lang} englishOnly eyebrow="For cafés" title="How ordering works" updated="December 20, 2026">
      <p>
        <strong>Rolling out:</strong> quotes, samples and payment inside MatchaDB are being switched on wholesaler by wholesaler. Until a
        wholesaler offers them, you agree the quote and how to pay directly with them by message.
      </p>

      <h2>In short</h2>
      <ul>
        <li><strong>You pay nothing extra.</strong> The total on a quote is exactly what you pay. MatchaDB&apos;s fee is paid by the wholesaler, not by you.</li>
        <li><strong>You buy from the wholesaler, not from MatchaDB.</strong> They set the price, ship the order and handle any problem or refund.</li>
        <li><strong>You see the full price before anything is charged:</strong> goods, shipping and any tax, on one quote.</li>
        <li><strong>Samples come first if you like.</strong> Ask for one from a wholesaler&apos;s page.</li>
        <li><strong>You pay in one of two ways,</strong> chosen by the wholesaler on each quote: on a secure Stripe checkout page, or directly to the wholesaler by the method they give you.</li>
        <li><strong>MatchaDB does not hold your money, test the tea or guarantee delivery.</strong> We connect you and keep the record.</li>
      </ul>

      <h2>Step by step</h2>
      <ol>
        <li><strong>Find a wholesaler.</strong> Search the wholesale directory from your dashboard and read their page: minimum order, samples, shipping and where they ship.</li>
        <li><strong>Write to them first.</strong> Use <em>Request a quote</em> or <em>Request a sample</em> on their page, or send a message. Wholesalers can only reply to cafés that contact them; they never send unsolicited offers.</li>
        <li><strong>Receive a quote.</strong> The wholesaler confirms stock and sends a quote in your Orders page: each item and quantity, shipping, any sales tax and a note about delivery time or terms. If import duty or customs fees apply, ask who pays them before you accept.</li>
        <li><strong>Check it, then accept.</strong> Add your delivery address and agree to the order terms. You can decline instead, at no cost.</li>
        <li>
          <strong>Pay.</strong> The quote shows which way applies.
          <ul>
            <li><em>Pay on MatchaDB:</em> press <em>Accept and pay</em> and pay on Stripe&apos;s checkout page. The money goes to the wholesaler&apos;s own Stripe account.</li>
            <li><em>Pay the wholesaler directly:</em> the quote includes their payment instructions (for example a bank transfer, Wise, PayPal or their own invoice). Press <em>Accept quote</em>, pay them as described, then press <em>I have paid</em>. Only press it once the payment has really been sent.</li>
          </ul>
        </li>
        <li><strong>Shipping and tracking.</strong> When the wholesaler ships, you get a message with the tracking number and a <em>Track this parcel</em> link.</li>
        <li><strong>Reorder.</strong> On any paid order, press <em>Reorder</em>. The wholesaler answers with a fresh quote at their current prices.</li>
      </ol>

      <h2>Samples</h2>
      <p>
        MatchaDB takes no fee on samples, but the wholesaler may charge for the sample itself and for postage. A sample arrives as a
        normal quote marked <em>Sample</em>, so you see the price before you accept it. Samples crossing a border may be held at customs.
      </p>

      <h2>Taxes, duties and delivery</h2>
      <ul>
        <li>MatchaDB does not calculate sales tax. If the wholesaler charges tax, it appears as its own line on the quote.</li>
        <li>Import duty, customs fees and food-import rules in your country depend on where the tea comes from and where you are. They are between you and the wholesaler; read the quote and ask first.</li>
        <li>Prices are shown in US dollars. Your bank or payment service may add its own fees, which MatchaDB does not control.</li>
      </ul>

      <h2>If something goes wrong</h2>
      <ul>
        <li>Write to the wholesaler from the order. They are responsible for the goods, delivery, refunds and returns.</li>
        <li>MatchaDB does not test, grade or certify matcha, and does not guarantee quality, delivery or that a wholesaler will honour a quote.</li>
        <li>For a Stripe payment, refunds and disputes are handled by the wholesaler through Stripe. For a direct payment, they are between you and the wholesaler.</li>
        <li>Pay only as instructed on the quote in your Orders page. If anyone asks you to pay somewhere else, or to move the conversation off MatchaDB, treat it with care and tell us at {CONTACT_EMAIL}.</li>
      </ul>

      <h2>Limits today</h2>
      <ul>
        <li>Quotes and payments are in US dollars only, and these screens are in English only.</li>
        <li>There are no invoices with payment terms such as net 30. You pay when you accept.</li>
      </ul>

      <p>
        The full legal terms are in the <Link href="/terms#orders">order terms</Link>. Questions or ideas? Write to{" "}
        <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
      </p>
    </LegalPage>
  );
}
