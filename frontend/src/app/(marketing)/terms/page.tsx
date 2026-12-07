import type { Metadata } from "next";
import Link from "next/link";
import { SITE } from "@/lib/site-config";
import { getSiteSettings } from "@/lib/site-settings";
import { getPlanCatalog } from "@/lib/plan-catalog-server";
import { retentionSummary } from "@/lib/plan-catalog";
import { LegalPage, H2, P, UL } from "@/components/legal/legal-page";

export async function generateMetadata(): Promise<Metadata> {
  const site = await getSiteSettings();
  return {
    title: "Terms of Service",
    description: `The terms and conditions for using ${site.site_name}.`,
    alternates: { canonical: "/terms" },
  };
}

const UPDATED = "November 28, 2026";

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
        <li>circumvent plan limits, quotas, rate limits or security measures, or resell the Service without permission.</li>
      </UL>
      <P>We may suspend or terminate access for violations.</P>

      <H2>4. Your files &amp; content</H2>
      <P>
        You retain all ownership of the files you process. You grant us a limited, temporary license to store and process
        your files <strong>only</strong> to perform the task you request, after which they are deleted automatically (
        {retention}). You are solely responsible for the files you submit and for keeping your own backups.
      </P>

      <H2>5. Plans, billing &amp; refunds</H2>
      <UL>
        <li>
          <strong>Our plans</strong> are described on our{" "}
          <Link href="/#pricing" className="text-primary underline-offset-2 hover:underline">pricing page</Link>. Limits
          (file size, daily tasks, storage, retention) apply per plan.
        </li>
        <li>
          <strong>Payments</strong> are processed securely by Razorpay. Paid plans are currently a{" "}
          <strong>one-time purchase that grants the plan {period}</strong> and do not auto-renew; you may renew at
          any time.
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
        <li>Prices and plan features may change; changes apply to future purchases.</li>
      </UL>

      <H2>6. AI features</H2>
      <P>
        AI tools (captioning, translation, text-to-speech, transcription) may use third-party providers and can produce
        inaccurate or unexpected results. Review outputs before relying on them. Do not submit content you are not permitted
        to share with those providers.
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
