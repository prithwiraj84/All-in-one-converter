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
  return pageMetadata({ title: "Privacy Policy", description: `How ${site.site_name} collects, uses and protects your information and files: what stays on your device, what is uploaded, and when it's deleted.`, path: "/privacy" });
}

const UPDATED = "December 22, 2026";

export default async function PrivacyPage() {
  const [site, plans] = await Promise.all([getSiteSettings(), getPlanCatalog()]);
  // Follows Admin Panel → Plans, so this promise always matches what the server does.
  const retention = retentionSummary(plans);
  const name = site.site_name;
  const email = site.contact_email;
  return (
    <LegalPage
      title="Privacy Policy"
      updated={UPDATED}
      intro={`This Privacy Policy explains how ${name} ("we", "us", "our") collects, uses, shares and protects information when you use ${SITE.url}, its installable app and our file tools (the "Service"). By using the Service you agree to this policy.`}
    >
      <H2>1. Information we collect</H2>
      <P>We collect only what we need to run the Service:</P>
      <UL>
        <li>
          <strong>Account information.</strong> If you create an account, we store your email address and, where you sign
          in with Google or GitHub, your name and profile photo as provided by that login. If you ask us to set up an
          account for you, we store the email address (and name, if given) you provide and send you an invitation to
          choose your own password. Authentication is handled by Supabase.
        </li>
        <li>
          <strong>Files you upload.</strong> Files you submit for server-side processing are stored temporarily only to
          perform the requested task (see “How we handle your files” below).
        </li>
        <li>
          <strong>Usage data.</strong> For signed-in users we record a history of conversions (the tool used, timestamps,
          output file name and size) so you can see and re-download recent results from your dashboard.
        </li>
        <li>
          <strong>Payment information.</strong> Paid plans are processed by Razorpay. We do <strong>not</strong> receive or
          store your card, UPI or bank details. We record the Razorpay payment and order IDs, the amount, the plan bought,
          the date, any coupon used and the discount it gave, and when your plan expires.
        </li>
        <li>
          <strong>Billing details (optional).</strong> If you add them, your name, company, GSTIN, address and state, which
          are printed on your invoices. Issued invoices keep the details they were issued with.
        </li>
        <li>
          <strong>Auto-renew.</strong> If you choose it, the Razorpay subscription reference for your plan. The mandate
          itself (UPI AutoPay or card) is held by Razorpay, not us.
        </li>
        <li>
          <strong>Student verification (optional).</strong> The student email you verify and how long the verification
          lasts. The one-time code is stored only in scrambled (hashed) form and expires after 15 minutes.
        </li>
        <li>
          <strong>Referrals.</strong> Your invite code, who joined with your link, and the rewards given.
        </li>
        <li>
          <strong>Share links.</strong> For each link you create: the file name and size, expiry, download limit and count,
          and — if you set one — the password, stored only as a one-way hash we can&apos;t read back.
        </li>
        <li>
          <strong>Feedback and preferences.</strong> Thumbs up/down and comments you give after a conversion (linked to
          your account if you&apos;re signed in), your favourite tools, and whether you want “your file is ready” emails.
        </li>
        <li>
          <strong>Technical data, cookies &amp; device storage.</strong> Standard log data (IP address, browser type) for
          security and rate-limiting, cookies needed for sign-in, a few small preferences saved on your device, plus
          optional analytics/advertising cookies (see section 6).
        </li>
      </UL>

      <H2>2. How we handle your files</H2>
      <UL>
        <li>
          <strong>Many tools work on your own device.</strong> Editing, signing, cropping, organizing, comparing and
          filling PDFs, exam photos and signatures, ID cards on A4, collages, the invoice, rent receipt and resume makers,
          the word counter, password generator and unit converter run <strong>only in your browser</strong>. What you add or
          type there is not sent to our servers. (A few of these load small code files from us; your content stays with you.)
        </li>
        <li>
          <strong>Some tools try your device first.</strong> Image conversion and compression, joining, splitting and
          rotating PDFs, PDF to JPG, JPG to PDF and CSV/JSON conversion are done in your browser when it can open the file.
          If it can&apos;t (for example an iPhone HEIC photo in Chrome), the file is sent to our server instead. The tool&apos;s page
          tells you which kind it is.
        </li>
        <li>
          <strong>Some screens send one step to our server.</strong> Redact PDF uploads your file when you press the redact
          button, and the Passport Photo Maker uploads the framed photo only if you ask for a white background.
        </li>
        <li>
          <strong>Server-side tools auto-delete your files.</strong> Files processed on our servers are deleted
          automatically — <strong>{retention}</strong> — after which both the upload and the result are permanently
          removed.
        </li>
        <li>
          <strong>We do not sell your files or use them to train AI models.</strong> Your documents remain yours.
        </li>
      </UL>
      <P>In plain terms:</P>
      <UL>
        <li>Your files are automatically deleted from our servers shortly after your conversion is done.</li>
        <li>
          We never keep your files longer than the retention window above. For Chat with PDF this includes the text we read
          from your document; your questions and our answers are not stored by us.
        </li>
        <li>After that window, your files are permanently removed — both the upload and the result.</li>
        <li>No one on our team can view, access, or download your files.</li>
        <li>Your files are processed automatically and are never seen by a person.</li>
        <li>All uploads and downloads happen over a secure, encrypted connection (HTTPS).</li>
        <li>We only collect the minimum data needed to keep the Service running.</li>
        <li>You can try many tools without an account; a free sign-in is only needed to download your results.</li>
        <li>
          We never sell your files, and we only share them with the specific providers needed to run the tool you chose
          (e.g. the AI providers in section 4) — never for advertising.
        </li>
        <li>Your files belong to you — we claim no rights over anything you convert.</li>
      </UL>

      <H2>3. What our team can see</H2>
      <P>
        A small number of authorized administrators can use a protected admin panel to run the Service. It shows only:
      </P>
      <UL>
        <li>account details — email address, name, plan and sign-up date;</li>
        <li>activity details — the tools used, file names, sizes, dates and whether a task succeeded;</li>
        <li>payment records and coupons used (as described in section 1), and team and API-key settings.</li>
      </UL>
      <P>
        Administrators use this only to give support, manage plans and payments, keep the Service secure and prevent abuse.
        They <strong>cannot</strong> open, view or download the contents of your files — the admin panel has no access to
        them. Administrators can correct account details, change plans, revoke API keys, remove records, and delete accounts
        when you ask or when these rules or our Terms are broken. Admin actions are logged.
      </P>

      <P>
        <strong>Importing from a link.</strong> When you import a file from a link, our server downloads the file at the
        public address you provide and passes it to your browser; it isn&apos;t kept. It is then handled like any other
        upload.
      </P>

      <H2>4. AI-powered tools</H2>
      <P>
        Some AI tools send your content to third-party providers solely to perform the task you requested. Google’s Gemini
        API receives:
      </P>
      <UL>
        <li>the text of your document and your questions, for Chat with PDF;</li>
        <li>the text of your document, for AI Notes, AI Quiz and higher-quality translation;</li>
        <li>the text of your resume and any job description you paste, for the AI Resume Checker;</li>
        <li>pictures of your pages, for Handwriting to Text, and your image, for image captioning.</li>
      </UL>
      <P>
        Text-to-speech uses Microsoft’s neural voice service. Speech-to-text, subtitles and background removal run on our own
        servers. We send this content only to return your result, and the provider handles it under its own terms. Please
        don&apos;t use these tools for documents you aren&apos;t allowed to share, or for secrets such as passwords and full ID
        numbers.
      </P>

      <H2>5. How we use your information</H2>
      <UL>
        <li>To provide, operate and improve the Service and your conversions.</li>
        <li>To enforce plan limits, quotas and security (rate-limiting, abuse prevention).</li>
        <li>To process payments, manage your subscription and keep legally required financial records.</li>
        <li>To answer your support requests.</li>
        <li>To communicate important service or account notices, including site-wide announcements.</li>
        <li>
          To send emails you&apos;d expect: a “your file is ready” note when a long conversion finishes (turn it off in
          Settings), student verification codes and reminders to verify again before a free student plan ends, and
          referral reward notices.
        </li>
        <li>To issue invoices, run the referral program and student benefits, and improve tools using your feedback.</li>
      </UL>

      <H2>6. Cookies, device storage &amp; advertising</H2>
      <P>
        We use essential cookies for authentication. We also save a few small preferences in your browser’s storage — for
        example, your cookie choice, that you closed an announcement banner, a coupon or invite code from a link you
        opened (kept for up to 30 days so it can be applied), or your favourite tools when you&apos;re not signed in. The GST
        invoice, rent receipt and resume makers save what you typed in the same place, so it is there next time. We never
        receive it, and it stays until you press “Clear” in the tool or clear your browser data. On a shared computer, press
        “Clear” when you finish. If
        you allow browser notifications, your browser shows a pop-up when a conversion finishes. None of this is used to
        track you.
      </P>
      <P>
        <strong>Installable app.</strong> You can install {name} as an app on your phone, tablet or computer. It is the same
        website, covered by this policy. It opens on a home screen with the last few tools you used. That list is saved only
        on your device, and you can clear it there. To show a friendly message when you’re offline, your browser keeps one small offline
        page on your device; it contains no personal data, and removing the app or clearing site data deletes it.
      </P>
      <P>
        We do not track you across other websites ourselves. We may use analytics and, on the Free plan, third-party
        advertising (such as Google AdSense). Advertising partners may use cookies to show relevant ads and measure
        performance. Paid (Pro/Business) users are not shown ads. Where required (e.g. in the EEA/UK), we ask for your
        consent before setting non-essential cookies, and you can withdraw it at any time through the cookie settings.
      </P>

      <H2>7. Third-party services we rely on</H2>
      <UL>
        <li><strong>Supabase</strong> — authentication, database, account emails (sign-up, invitations, password reset) and file storage.</li>
        <li><strong>Hugging Face</strong> — backend hosting and file processing.</li>
        <li><strong>Render</strong> — website (frontend) hosting.</li>
        <li><strong>Razorpay</strong> — payment processing.</li>
        <li><strong>Email delivery</strong> (Resend or our own mail server) — welcome and purchase-receipt emails, team invitations and plan-expiry reminders.</li>
        <li>
          <strong>Google</strong> — sign-in, the Gemini AI API, and (Free plan) advertising. Google&apos;s sign-in button is
          loaded from Google on the pages where you can sign in.
        </li>
        <li>
          <strong>Cloudflare</strong> — public DNS lookups that check a student email&apos;s domain can receive mail (only
          the domain name, e.g. “college.ac.in”, is looked up — never your address).
        </li>
        <li><strong>Microsoft</strong> — text-to-speech voices.</li>
      </UL>
      <P>Each provider processes data under its own privacy policy.</P>

      <H2>8. Sharing your information</H2>
      <P>
        We do not sell your personal information. We share data only with the service providers above to operate the
        Service, or where required by law.
      </P>

      <H2>9. Data retention</H2>
      <UL>
        <li>Uploaded files and their results are deleted automatically within the windows in section 2.</li>
        <li>
          Account details, conversion history, teams and API keys are kept while your account is active and are deleted
          when your account is deleted.
        </li>
        <li>
          Payment records (section 1 — never card details) are kept for as long as tax and accounting law requires, even
          after your account is deleted. They are then no longer linked to an account.
        </li>
        <li>Invoices are kept for as long as tax law requires, like payment records.</li>
        <li>
          Share-link records are kept with your account; the shared file itself is still deleted on its normal schedule,
          so a link never outlives its file. Turn links off anytime in My Files.
        </li>
        <li>Feedback is kept to improve the tools and is unlinked from your account if you delete it.</li>
        <li>Server and security logs are kept only as long as needed for security and troubleshooting.</li>
      </UL>

      <H2>10. Your rights</H2>
      <P>
        You can access and download your recent files from your dashboard, delete individual files, and ask us to correct
        your details or delete your account and its data by emailing us. We will act on your request promptly. Depending
        on your location, you may have rights to access, correct, delete or port your personal data (e.g. under the GDPR or
        India’s Digital Personal Data Protection Act, 2023).
      </P>

      <H2>11. Security</H2>
      <P>
        Files are transferred over encrypted (TLS) connections and stored in isolated, automatically-purged locations.
        Access to user data is restricted to specifically authorized administrator accounts, and their actions are logged.
        No method of transmission or storage is 100% secure, but we take reasonable measures to protect your information.
      </P>

      <H2>12. Children</H2>
      <P>The Service is not directed to children under 13 (or the minimum age in your country), and we do not knowingly collect their data.</P>

      <H2>13. Changes to this policy</H2>
      <P>We may update this policy from time to time. Material changes will be reflected by the “Last updated” date above.</P>

      <H2>14. Contact</H2>
      <P>
        Questions or requests? Email us at{" "}
        <Link href={`mailto:${email}`} className="text-primary underline-offset-2 hover:underline">
          {email}
        </Link>
        . See also our{" "}
        <Link href="/terms" className="text-primary underline-offset-2 hover:underline">
          Terms of Service
        </Link>
        .
      </P>
    </LegalPage>
  );
}
