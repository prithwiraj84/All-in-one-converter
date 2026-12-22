import type { Metadata } from "next";
import Link from "next/link";
import { pageMetadata } from "@/lib/seo";
import { SITE } from "@/lib/site-config";
import { getSiteSettings } from "@/lib/site-settings";
import { getPlanCatalog } from "@/lib/plan-catalog-server";
import { retentionSummary } from "@/lib/plan-catalog";
import { LegalPage, H2, P, UL } from "@/components/legal/legal-page";

export async function generateMetadata(): Promise<Metadata> {
  const site = await getSiteSettings();
  return pageMetadata({ title: "Terms of Service", description: `The terms for using ${site.site_name}: accounts, plans and payments, student and referral offers, fair use, your files and your rights.`, path: "/terms" });
}

const UPDATED = "December 22, 2026";

export default async function TermsPage() {
  const [site, plans] = await Promise.all([getSiteSettings(), getPlanCatalog()]);
  // Retention and billing periods follow Admin Panel → Plans.
  const retention = retentionSummary(plans);
  const periods = [...new Set(plans.filter((p) => p.purchasable).map((p) => p.period_days))];
  const period = periods.length === 1 ? `for ${periods[0]} days` : "for the period shown on the pricing page";
  const name = site.site_name;
  const email = site.contact_email;
  return (
    <LegalPage
      title="Terms of Service"
      updated={UPDATED}
      intro={`These Terms of Service ("Terms") govern your use of ${name} at ${SITE.url}, including its installable app (the "Service"). By accessing or using the Service, you agree to these Terms. If you do not agree, do not use the Service.`}
    >
      <H2>1. The Service</H2>
      <P>
        {name} provides online tools to convert, compress, edit and process files (PDF, images, audio, video,
        documents and more), including AI-assisted tools. We may add, change or remove features at any time.
      </P>
      <P>
        You can also install the Service as an app on supported phones, tablets and computers. The installed app is the
        same Service and these Terms apply to it. The Service may show announcements and link to third-party websites,
        which we do not control and are not responsible for.
      </P>

      <H2>2. Eligibility &amp; accounts</H2>
      <P>
        You must be at least 13 years old (or the minimum age in your country) to use the Service. Some features require an
        account; you are responsible for keeping your credentials secure and for all activity under your account.
      </P>
      <P>
        If you ask us to, we can set up an account for you and email you an invitation; by signing in you accept these
        Terms. To give support and keep the Service safe, our administrators may correct account details, change or
        grant plans, revoke API keys, and suspend or delete accounts as described in these Terms and our Privacy Policy.
      </P>

      <H2>3. Acceptable use</H2>
      <P>You agree not to use the Service to:</P>
      <UL>
        <li>upload, process or distribute content that is illegal, infringing, malicious, or that you do not have the right to use;</li>
        <li>violate the intellectual-property or privacy rights of others;</li>
        <li>upload malware, or attempt to disrupt, overload, reverse-engineer or gain unauthorized access to the Service;</li>
        <li>
          make false or misleading documents, for example receipts for rent that wasn&apos;t paid, invoices for sales that
          didn&apos;t happen, someone else&apos;s signature or ID, or a changed document presented as the original;
        </li>
        <li>circumvent plan limits, quotas, rate limits or security measures, or resell the Service without permission.</li>
      </UL>
      <P>We may suspend or terminate access for violations.</P>

      <H2>4. Your files &amp; content</H2>
      <P>
        You retain all ownership of the files you process. You grant us a limited, temporary license to store and process
        your files <strong>only</strong> to perform the task you request, after which they are deleted automatically (
        {retention}). You are solely responsible for the files you submit and for keeping your own backups.
      </P>
      <P>
        <strong>Sharing and importing.</strong> When you create a share link, anyone who has the link (and the password,
        if you set one) can download that file until the link expires, reaches its download limit or you turn it off.
        You are responsible for what you share and with whom. Only import files from a link that you have the right to
        use.
      </P>

      <H2>5. Plans, billing &amp; refunds</H2>
      <UL>
        <li>
          <strong>Our plans</strong> are described on our{" "}
          <Link href="/#pricing" className="text-primary underline-offset-2 hover:underline">pricing page</Link>. Limits
          (file size, daily tasks, storage, retention) apply per plan.
        </li>
        <li>
          <strong>Payments</strong> are processed securely by Razorpay. You can pay once — a{" "}
          <strong>one-time purchase that grants the plan {period}</strong>, which does not renew — and renew any time.
        </li>
        <li>
          <strong>Auto-renew (where offered).</strong> If you choose “Renew automatically”, you authorise us, through
          Razorpay (for example UPI AutoPay or your card), to charge the plan&apos;s price at the start of each period until
          you turn it off. You&apos;ll be notified before each charge as required by RBI rules. Turn it off anytime in
          Settings: no further charges are made and your plan stays active until the end of the period already paid for.
          Coupons and discounts apply to one-time payments only.
        </li>
        <li>
          <strong>Invoices.</strong> An invoice is issued for every payment and can be downloaded from Settings. If you
          need a GST invoice in your business&apos;s name, add your GSTIN and details in Settings before you pay — issued
          invoices can&apos;t be changed.
        </li>
        <li>
          <strong>Refunds.</strong> Because the Service is delivered immediately, payments are generally non-refundable
          except where required by law or in case of a clear billing error. Contact us if you believe you were charged in
          error.
        </li>
        <li>
          <strong>Coupons &amp; discounts.</strong> Coupon codes and offers work only within their stated conditions
          (plans, dates, number of uses, eligible customers). One coupon applies per order; the best automatic offer is
          applied if you don&apos;t enter a code. Coupons have no cash value, can&apos;t be exchanged or combined, and we
          may end or change an offer at any time (purchases already made are not affected). Any refund is limited to the
          amount you actually paid.
        </li>
        <li>
          We may grant complimentary or extended plans at our discretion (for example, for support or promotions). These
          have no cash value and end on the date shown in your dashboard.
        </li>
        <li>
          We keep records of payments (never card details) as required by tax and accounting law, including after an
          account is deleted.
        </li>
        <li>
          <strong>Referral rewards.</strong> When the referral program is running, you and a friend you invite may each
          receive free days of a plan, as described in your dashboard. Invite links work only for genuinely new accounts;
          self-referrals, duplicate or fake accounts and other abuse don&apos;t qualify, and we may withhold or remove
          rewards and suspend accounts involved. Rewards have no cash value and can&apos;t be transferred. We may change or
          end the program at any time; rewards already given are not affected.
        </li>
        <li>
          <strong>Student plan and discount.</strong> Where offered, it requires verifying an email address issued by a
          school, college or university that you currently use. Verified students may get a plan free of charge (shown in
          your Settings) and/or student discounts, for as long as the verification lasts; it must then be repeated. When the
          verification ends or is revoked, the free plan ends and your account returns to Free — any days you paid for are
          kept. One student email can be used for one account only. We may revoke student benefits if verification was
          obtained improperly or you are no longer a student. The free plan has no cash value.
        </li>
        <li>Prices and plan features may change; changes apply to future purchases.</li>
      </UL>

      <H2>6. AI features</H2>
      <P>
        AI tools (such as chat with a document, notes, quizzes, handwriting reading, resume checks, captioning, translation,
        text-to-speech and transcription) may use third-party providers and can produce
        inaccurate or unexpected results. Review outputs before relying on them. Do not submit content you are not permitted
        to share with those providers.
      </P>

      <P>
        <strong>Documents, forms and official sizes.</strong> The GST invoice, rent receipt, resume, exam photo and passport
        photo tools are aids, not tax, legal or official advice. Sizes and rules come from public notices and change often, so
        check them with the authority, employer or adviser concerned before you rely on the result. Sign PDF places an image of
        a signature on a page; it is not a certificate-based digital signature. The GST invoice maker doesn&apos;t register
        e-invoices or file returns. Check redacted files before you share them.
      </P>

      <H2>7. Intellectual property</H2>
      <P>
        The Service, including its software, design and branding, is owned by us and protected by law. These Terms grant you
        no rights to our intellectual property other than to use the Service as permitted.
      </P>

      <H2>8. Disclaimers</H2>
      <P>
        The Service is provided <strong>“as is” and “as available”</strong>, without warranties of any kind, express or
        implied, including merchantability, fitness for a particular purpose and non-infringement. We do not warrant that
        conversions will be error-free, that the Service will be uninterrupted, or that files will always be available
        before their automatic deletion.
      </P>

      <H2>9. Limitation of liability</H2>
      <P>
        To the maximum extent permitted by law, we will not be liable for any indirect, incidental, special or
        consequential damages, or for any loss of data, files, profits or goodwill, arising from your use of the Service.
        Our total liability for any claim will not exceed the amount you paid us in the 3 months before the claim (or, if
        you paid nothing, INR 1,000).
      </P>

      <H2>10. Indemnification</H2>
      <P>
        You agree to indemnify and hold us harmless from claims arising out of your files, your use of the Service, or your
        violation of these Terms or any law.
      </P>

      <H2>11. Termination</H2>
      <P>
        You may stop using the Service at any time and ask us to delete your account. We may suspend or terminate your
        access, or delete your account, if you violate these Terms or to protect the Service. When an account is deleted,
        its data is removed as described in our Privacy Policy (payment records are kept where the law requires). Sections
        that by their nature should survive termination (e.g. ownership, disclaimers, liability) will survive.
      </P>

      <H2>12. Governing law</H2>
      <P>These Terms are governed by the laws of India, without regard to conflict-of-law rules, and disputes are subject to the courts of India.</P>

      <H2>13. Changes</H2>
      <P>We may update these Terms; the “Last updated” date reflects the latest version. Continued use after changes means you accept them.</P>

      <H2>14. Contact</H2>
      <P>
        Questions about these Terms? Email{" "}
        <Link href={`mailto:${email}`} className="text-primary underline-offset-2 hover:underline">
          {email}
        </Link>
        . See also our{" "}
        <Link href="/privacy" className="text-primary underline-offset-2 hover:underline">
          Privacy Policy
        </Link>
        .
      </P>
    </LegalPage>
  );
}
