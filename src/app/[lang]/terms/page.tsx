import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LegalPage } from "@/components/LegalPage";
import { isLocale, type Locale } from "@/i18n/config";
import { CONTACT_EMAIL, SITE_URL } from "@/lib/site";

export const metadata: Metadata = {
  title: "Terms of Use",
  description: "Terms for using MatchaDB: data accuracy, trademarks, disclosures, and the rules for wholesale orders, payments and fees.",
  alternates: { canonical: `${SITE_URL}/terms` },
};

export default async function TermsPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang: raw } = await params;
  if (!isLocale(raw)) notFound();
  const lang: Locale = raw;
  return (
    <LegalPage lang={lang} englishOnly eyebrow="Legal" title="Terms of Use" updated="December 20, 2026">
      <p>By using matchadb.com you agree to these terms. If you don&apos;t agree, please don&apos;t use the site.</p>

      <h2>Informational use only</h2>
      <p>
        MatchaDB compiles pricing, sourcing, grade, and tasting information from brands&apos; own
        product pages and published research. It is provided for general information, not as
        professional, medical, or purchasing advice. Statements about what a product contains or does come from the brand&apos;s own pages; they are the brand&apos;s claims, not ours, and MatchaDB has not verified them. We make no health or medical claims of our own and do not estimate composition figures. The research library describes what published studies examine and is not medical advice.
      </p>

      <h2>Accuracy and prices</h2>
      <p>
        We work to keep data correct and current, but prices, availability, formulations, and claims
        change, and we can make mistakes. Always confirm price, size, and details on the seller&apos;s
        site before you buy. We provide the site &ldquo;as is,&rdquo; without warranties of any kind.
      </p>

      <h2>No affiliation; trademarks</h2>
      <p>
        Brand names, logos, and trademarks belong to their owners and are used only to identify and link
        to each brand&apos;s own products. MatchaDB is independent and is not affiliated with,
        sponsored by, or endorsed by any brand listed. Rankings and ordering reflect our own editorial
        judgment and are not endorsements.
      </p>

      <h2>Links, ads, affiliate relationships, and sponsored content</h2>
      <p>
        The site links to third-party websites and may show third-party ads or affiliate links. We
        aren&apos;t responsible for their content, products, or practices, and any transaction is
        between you and that seller.
      </p>
      <p>
        <strong>Affiliate links.</strong> Some links to brand, retailer, or other websites may be
        affiliate links. If you click one and make a purchase, MatchaDB may earn a commission from the
        seller. This costs you nothing extra, and the price you pay is the same as without the link. We
        aim to mark pages and links that contain affiliate links.
      </p>
      <p>
        <strong>Independence.</strong> Commissions, advertising, and any other compensation do not decide
        which products, brands, stores, or cafés we list, how we describe them, or how they are ordered.
        Product, brand, store, and café information comes from the seller&apos;s own published pages and
        other public sources, as described on each page, and a listing is not an endorsement or a
        recommendation.
      </p>
      <p>
        <strong>Sponsored content.</strong> If a brand, store, or café ever pays for placement, a featured
        listing, or other promotion, we will label it clearly as sponsored or an ad. Ratings and reviews
        written by members are never edited or ranked in exchange for payment.
      </p>
      <p>
        <strong>Advertising and your choices.</strong> Ads and advertising cookies are used only if you
        choose Accept in the cookie banner; see our Privacy Policy for how data is handled and how to opt
        out.
      </p>

      <h2>Accounts and user content</h2>
      <p>
        You can use MatchaDB without an account. If you sign in and post ratings, reviews, comments or
        photos, you are responsible for what you write and upload. Photos must be yours to share and must
        not show other people or private information. Reviews must be your own honest experience with the product.
        They must not contain ads, links, personal information, hate or harassment, or health or medical claims (for example
        that a product treats, cures or prevents a condition), and must not be
        posted by or for a brand about its own products or its competitors&apos; products. You keep
        ownership of what you write and give MatchaDB a free, worldwide licence to display it on the
        site. Reviews, comments and photos appear as soon as you post them; we look at activity afterwards. We may decline, hide or remove any content, or
        close any account, at our discretion. Reviews are individual opinions of their authors, not
        statements by MatchaDB.
      </p>

      <h2>Acceptable use</h2>
      <p>
        Don&apos;t scrape the site at a rate that degrades it for others, attempt to disrupt or breach
        it, or republish its compiled dataset wholesale without permission.
      </p>

      <h2 id="orders">Business connections, wholesale orders and payments</h2>
      <p>
        This part applies to cafés and other buyers (&ldquo;buyers&rdquo;) and to wholesalers and other
        sellers (&ldquo;sellers&rdquo;) who use MatchaDB to find each other, exchange messages, request
        quotes or samples, or send and pay quotes. These features are for businesses only. By using them
        you confirm that you act for a business, not as a consumer, and have authority to bind it.
      </p>

      <h3>What MatchaDB is, and is not</h3>
      <p>
        MatchaDB only makes it easier for buyers and sellers to connect, talk and pay.{" "}
        <strong>
          Every sale is a contract between the buyer and the seller alone. MatchaDB is not a party to it,
          and is not the seller, buyer, reseller, distributor, importer, manufacturer, shipper, broker,
          escrow holder, lender, guarantor or agent of either side.
        </strong>{" "}
        We do not own, hold, inspect, test, certify, store or ship any product, and we do not set prices
        or terms. We do not vet or guarantee any buyer or seller. A listing, a claimed page, a quote or a
        connected payment account is not an endorsement or a verification of quality, licensing,
        insurance, solvency or honesty. Do your own checks before you buy or sell.
      </p>

      <h3>The seller is responsible for the sale</h3>
      <p>The seller alone is responsible and liable for:</p>
      <ul>
        <li>the products, including their description, quality, safety, contamination, allergens, freshness, origin and grade;</li>
        <li>food, health, labelling, import, export, licensing and registration laws, duties and recalls;</li>
        <li>prices, quotes, samples, stock, packing, shipping, delivery, loss or damage in transit and delays;</li>
        <li>warranties, returns, refunds, cancellations, chargebacks, disputes and customer service;</li>
        <li>its own taxes and invoices, and the sales or use tax on its sales, except where the law requires a marketplace to collect or remit it;</li>
        <li>keeping insurance suited to its business, including product liability insurance.</li>
      </ul>
      <p>
        The buyer is responsible for checking the quote before paying, inspecting goods on arrival,
        raising problems with the seller, and using and reselling the products lawfully.
      </p>

      <h3>Payments</h3>
      <p>
        A seller chooses, on each quote, one of two ways to be paid. MatchaDB never receives or holds the sale money
        (only its own fee) and does not store card or bank account numbers.
      </p>
      <ul>
        <li>
          <strong>Pay on MatchaDB.</strong> Payments are processed by Stripe, an independent company, into the
          seller&apos;s own Stripe account. Sellers must accept the{" "}
          <a href="https://stripe.com/legal/connect-account" rel="noopener noreferrer" target="_blank">
            Stripe Connected Account Agreement
          </a>{" "}
          and buyers pay on Stripe&apos;s checkout page. The seller is the merchant of record. We are not responsible
          for Stripe&apos;s acts, outages, fees, holds, reserves, reversals, declines or payout timing.
        </li>
        <li>
          <strong>Paid another way.</strong> The seller writes payment instructions on the quote (for example a bank
          transfer, Wise, PayPal or the seller&apos;s own invoice). The buyer accepts the quote and pays the seller
          directly, outside MatchaDB. The seller must keep a business card on file with MatchaDB (set up through
          Stripe) for MatchaDB&apos;s fee. The order becomes paid when the seller marks it paid, or when the buyer
          confirms that it has paid or received the goods. Such a payment is entirely between the buyer and the
          seller, and we are not responsible for it.
        </li>
      </ul>
      <p>
        A buyer who confirms payment must do so only once the payment has really been sent. A quote&apos;s shipping and
        tax together may not exceed the larger of 35% of the goods or $100. MatchaDB is not responsible for fraud by a
        buyer or seller, and does not guarantee that a buyer will pay or that a seller will deliver.
      </p>

      <h3>MatchaDB&apos;s fee</h3>
      <ul>
        <li>
          <strong>There is no fee to join, list or send quotes.</strong> Stripe&apos;s processing fees are
          separate.
        </li>
        <li>
          The seller pays MatchaDB a referral and service fee of <strong>10% of the price of the goods</strong>{" "}
          (not shipping or tax) on each order a buyer pays through MatchaDB during the 12 months starting
          with that buyer&apos;s first paid order with that seller. Buyers pay MatchaDB no separate fee.
        </li>
        <li>
          <strong>On Stripe orders</strong>, by connecting a payment account the seller authorizes MatchaDB and Stripe
          to deduct the fee automatically from each payment. Stripe&apos;s own processing fees are separate and are paid
          by the seller.
        </li>
        <li>
          <strong>On orders paid another way</strong>, the seller authorizes MatchaDB to charge the fee to the card on
          file at the moment the order is marked paid. If the charge fails the order cannot be marked paid; a failed
          fee charge is retried whenever the seller opens their orders, and the seller cannot send new quotes until it
          clears. If the buyer confirms that it has paid or received the order, the fee is charged and the order is
          marked paid even if the seller has not done so. If the seller was not actually paid, the seller must press
          &ldquo;I was not paid&rdquo; on the order; the fee stays while MatchaDB reviews it with the seller. Once a
          buyer has confirmed payment, neither side can cancel the order.
        </li>
        <li>
          Samples carry no fee and do not start the 12 months. Orders placed outside MatchaDB carry no fee.
        </li>
        <li>
          The fee is earned when the buyer&apos;s payment succeeds, or when an order paid another way is marked paid.{" "}
          <strong>If the seller refunds an order in full, we return the fee</strong> (automatically for Stripe orders;
          to the card on file when the seller marks an order paid another way as refunded). It is not returned, in
          whole or part, for partial refunds, lost chargebacks or disputes, unless we choose to or the law requires it.
        </li>
        <li>The seller is responsible for any tax on the fee. We may deduct or invoice amounts a seller owes us.</li>
        <li>
          We may waive or reduce the fee for a stated period. We may change it by posting new terms at
          least 30 days ahead. A change does not affect orders already paid, and never raises the fee or extends
          the 12 months for a buyer whose 12 months with that seller have already started.
        </li>
      </ul>

      <h3>Disputes between buyers and sellers</h3>
      <p>
        Buyers and sellers resolve disputes with each other. We may help or share records, but have no duty
        to, and we do not decide disputes or refund money we did not receive.{" "}
        <strong>
          You release MatchaDB from every claim, demand and loss arising from a dealing, product, payment
          or dispute with another user, including claims that MatchaDB&apos;s own negligence contributed.
        </strong>
      </p>

      <h2>Disclaimer of warranties</h2>
      <p>
        <strong>
          THE SITE AND ALL ITS FEATURES, INCLUDING MESSAGES, QUOTES AND PAYMENTS, ARE PROVIDED &ldquo;AS
          IS&rdquo; AND &ldquo;AS AVAILABLE.&rdquo; TO THE FULLEST EXTENT THE LAW ALLOWS, MATCHADB DISCLAIMS
          ALL WARRANTIES, EXPRESS OR IMPLIED, INCLUDING MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE,
          TITLE, NON-INFRINGEMENT AND ACCURACY. MATCHADB MAKES NO WARRANTY ABOUT ANY PRODUCT, BUYER OR
          SELLER, OR THAT THE SITE WILL BE UNINTERRUPTED, SECURE OR FREE OF ERRORS.
        </strong>
      </p>

      <h2>Limitation of liability</h2>
      <p>
        In these terms &ldquo;MatchaDB&rdquo; includes the site&apos;s owner and operator, any company that
        operates it, and their owners, members, managers, employees and contractors.
      </p>
      <p>
        <strong>
          TO THE FULLEST EXTENT THE LAW ALLOWS, MATCHADB IS NOT LIABLE FOR ANY PRODUCT, SALE, PAYMENT,
          SHIPMENT, INJURY, ILLNESS, PROPERTY DAMAGE OR ACT OF ANY BUYER, SELLER OR THIRD PARTY, OR FOR ANY
          INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL OR PUNITIVE DAMAGES, OR LOST PROFITS, BUSINESS,
          GOODWILL OR DATA, ARISING FROM THE SITE OR RELIANCE ON IT. MATCHADB&apos;S TOTAL LIABILITY FOR ALL
          CLAIMS IS LIMITED TO THE GREATER OF US $100 OR THE FEES MATCHADB KEPT FROM THE ORDER THAT GAVE
          RISE TO THE CLAIM. THESE LIMITS APPLY TO EVERY LEGAL THEORY, INCLUDING CONTRACT, STRICT LIABILITY
          AND MATCHADB&apos;S OWN NEGLIGENCE.
        </strong>
      </p>
      <p>Nothing in these terms excludes liability that the law does not allow to be excluded.</p>

      <h2>Indemnity</h2>
      <p>
        <strong>
          You will defend, indemnify and hold harmless MatchaDB from all claims, losses, fines, taxes and
          costs, including reasonable attorneys&apos; fees, arising from your products, sales, purchases,
          content or dealings with other users, your breach of these terms or of any law, or your violation
          of anyone&apos;s rights. For sellers this includes any claim about a product they sold. This
          applies even if MatchaDB&apos;s own negligence is alleged to have contributed.
        </strong>
      </p>

      <h2>Law and disputes with MatchaDB</h2>
      <p>
        Texas law governs these terms, and claims against MatchaDB are brought only in the state or federal
        courts located in Texas. A claim must be filed within two years and one day after it arises.{" "}
        <strong>
          YOU AND MATCHADB WAIVE TRIAL BY JURY, AND CLAIMS MAY BE BROUGHT ONLY INDIVIDUALLY, NOT AS PART OF
          A CLASS OR REPRESENTATIVE ACTION.
        </strong>
      </p>

      <h2>Changes and general terms</h2>
      <p>
        We may update these terms; continued use after a change means you accept it. We may suspend or end
        any account or feature at any time. We may transfer these terms to a company that takes over the
        site. If part of these terms cannot be enforced, the rest stays in effect. The disclaimers, fee,
        release, limits and indemnity continue after an account is closed.
      </p>
      <p>
        Questions: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
      </p>
    </LegalPage>
  );
}
