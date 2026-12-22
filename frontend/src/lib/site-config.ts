import type { FaqItem, StatItem } from "./types";

export const SITE = {
  name: "All in one converter",
  shortName: "AIO Converter",
  tagline: "All Your File Tools. One Powerful Platform.",
  description:
    "Convert, compress, edit, protect and optimize PDFs, images, videos, audio and documents using one intelligent platform. 100+ free file tools.",
  url: process.env.NEXT_PUBLIC_SITE_URL || "https://all-in-one-converter.devprithwiraj.in",
  ogImage: "/og.png",
  // Public contact (used in the footer + legal pages + support links). Swap for
  // a domain alias (e.g. support@your-domain) whenever you have one set up.
  email: "prithwirajdas84@gmail.com",
} as const;

/**
 * Social profiles (external links). ⚠️ Replace these with your REAL handles/URLs
 * — they power the footer's external + social links, which help SEO.
 */
export const SOCIAL = {
  twitter: "https://x.com/prithwirajdas84",
  github: "https://github.com/prithwiraj84/All-in-one-converter",
} as const;

export const NAV_LINKS = [
  { label: "Tools", href: "/tools" },
  { label: "Guides", href: "/guides" },
  { label: "Pricing", href: "/#pricing" },
  { label: "How it works", href: "/#how-it-works" },
  { label: "Security", href: "/#security" },
  { label: "FAQ", href: "/#faq" },
] as const;

export const HERO_STATS: StatItem[] = [
  { label: "Files Processed", value: 1_000_000, suffix: "+" },
  { label: "Powerful Tools", value: 100, suffix: "+" },
  { label: "Uptime", value: 99.9, suffix: "%" },
  { label: "Happy Users", value: 50_000, suffix: "+" },
];

export const HOW_IT_WORKS = [
  {
    step: 1,
    title: "Upload",
    description: "Choose your files, or drag and drop them on a computer. All the common formats work.",
    icon: "upload",
  },
  {
    step: 2,
    title: "Process",
    description: "Choose your options and let our optimized engine do the heavy lifting in seconds.",
    icon: "cpu",
  },
  {
    step: 3,
    title: "Download",
    description: "Grab your converted file instantly. We delete it automatically afterwards.",
    icon: "download",
  },
] as const;

export const SECURITY_FEATURES = [
  {
    title: "Automatic File Deletion",
    description: "Every uploaded and processed file is permanently deleted {retention}.",
    icon: "trash",
  },
  {
    title: "Encrypted Transfers",
    description: "Uploads and downloads travel over an encrypted (TLS) connection.",
    icon: "lock",
  },
  {
    title: "Secure Storage",
    description: "Files are stored in isolated, access-controlled buckets — never shared or indexed.",
    icon: "shield",
  },
  {
    title: "Privacy First",
    description: "We never sell your data or train models on your files. Your documents stay yours.",
    icon: "eye-off",
  },
] as const;


export const FAQS: FaqItem[] = [
  {
    question: "What is All in one converter?",
    answer:
      "All in one converter is a website with 100+ free tools for everyday file jobs: editing, merging, compressing and converting PDFs, photos, videos, audio and Office files. It also has AI tools, and makers for exam photos, GST invoices, rent receipts and resumes. It runs in any browser on a phone or computer, and you can install it as an app.",
  },
  {
    question: "Is All in one converter really free?",
    answer:
      "Yes. Every one of our 100+ tools is free to use with generous daily limits. Pro and Business plans unlock larger files, unlimited tasks, batch processing and an API.",
  },
  {
    question: "Are my files safe and private?",
    answer:
      "Absolutely. Files are transferred over encrypted TLS connections, stored in isolated buckets, and automatically deleted {retention}. We never share, sell or index your files.",
  },
  {
    question: "Do I need to install any software?",
    answer:
      "No. Everything works in your browser. Light jobs are done on your own device, and heavy ones on our server.",
  },
  {
    question: "What file formats do you support?",
    answer:
      "PDF, Word, Excel and PowerPoint; JPG, PNG, WebP, HEIC, GIF and TIFF images; MP3, WAV, M4A, OGG, FLAC and AAC audio; MP4, MOV, MKV, WebM and AVI video; ZIP, RAR, 7z and TAR archives; CSV, JSON and SRT; and TTF, OTF, WOFF and WOFF2 fonts.",
  },
  {
    question: "Is there a file size limit?",
    answer:
      "Yes, it depends on your plan — {file_limits}. See the pricing section for storage and daily limits.",
  },
  {
    question: "Can I use this on mobile?",
    answer:
      "Yes. Every tool works in a phone's browser, on Android and iPhone. You can also install the site as an app: use Install app in the menu, or Share and then Add to Home Screen on an iPhone. It opens on its own home screen with quick tools and the ones you used last.",
  },
];

export const FOOTER_SECTIONS = [
  {
    title: "PDF Tools",
    links: [
      { label: "Merge PDF", href: "/merge-pdf" },
      { label: "Split PDF", href: "/split-pdf" },
      { label: "Compress PDF", href: "/compress-pdf" },
      { label: "PDF to Word", href: "/pdf-to-word" },
      { label: "Edit PDF", href: "/edit-pdf" },
      { label: "Sign PDF", href: "/sign-pdf" },
    ],
  },
  {
    title: "Convert",
    links: [
      { label: "Word to PDF", href: "/word-to-pdf" },
      { label: "Image Converter", href: "/image-converter" },
      { label: "Video Converter", href: "/video-converter" },
      { label: "Audio Converter", href: "/audio-converter" },
      { label: "Exam Photo Resizer", href: "/exam-photo-resizer" },
      { label: "GST Invoice Maker", href: "/gst-invoice-maker" },
    ],
  },
  {
    title: "Product",
    links: [
      { label: "All Tools", href: "/tools" },
      { label: "How-to Guides", href: "/guides" },
      { label: "Pricing", href: "/#pricing" },
      { label: "API", href: "/api-docs" },
      { label: "Dashboard", href: "/dashboard" },
    ],
  },
  {
    title: "Company",
    links: [
      { label: "About", href: "/about" },
      { label: "Privacy", href: "/privacy" },
      { label: "Terms", href: "/terms" },
      { label: "Contact", href: "mailto:prithwirajdas84@gmail.com" },
    ],
  },
] as const;
