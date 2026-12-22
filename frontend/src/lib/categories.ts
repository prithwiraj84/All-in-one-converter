import {
  FileText,
  FileType2,
  Image as ImageIcon,
  Images,
  ScanText,
  FolderArchive,
  AudioLines,
  Film,
  Type,
  Sparkles,
  QrCode,
  Barcode,
  IdCard,
  Calculator,
  type LucideIcon,
} from "lucide-react";
import type { ToolCategory } from "./types";

/** Kept apart from the tool list, so menus can use it without loading every tool. */
export interface CategoryInfo {
  key: ToolCategory;
  label: string;
  /** Plain-language name for chips and menus (e.g. "Image to Text" for OCR). */
  short: string;
  description: string;
  icon: LucideIcon;
  /** Tailwind gradient classes for category accents. */
  gradient: string;
  accent: string;
}

export const CATEGORIES: CategoryInfo[] = [
  {
    key: "pdf",
    label: "PDF Tools",
    short: "PDF",
    description: "Edit, sign, merge, split, compress and protect PDF documents.",
    icon: FileText,
    gradient: "from-blue-500 to-indigo-600",
    accent: "text-blue-600",
  },
  {
    key: "document",
    label: "Document Tools",
    short: "Word & Office",
    description: "Convert between PDF, Word, Excel and PowerPoint.",
    icon: FileType2,
    gradient: "from-violet-500 to-purple-600",
    accent: "text-violet-600",
  },
  {
    key: "image",
    label: "Image Tools",
    short: "Images",
    description: "Convert, crop, resize and compress images, and make passport photos.",
    icon: ImageIcon,
    gradient: "from-cyan-500 to-sky-600",
    accent: "text-cyan-600",
  },
  {
    key: "ocr",
    label: "OCR Tools",
    short: "Image to Text",
    description: "Extract editable text from images and scanned PDFs.",
    icon: ScanText,
    gradient: "from-emerald-500 to-teal-600",
    accent: "text-emerald-600",
  },
  {
    key: "archive",
    label: "Archive Tools",
    short: "ZIP & Archive",
    description: "Extract and convert ZIP, TAR and other archives.",
    icon: FolderArchive,
    gradient: "from-amber-500 to-orange-600",
    accent: "text-amber-600",
  },
  {
    key: "audio",
    label: "Audio Tools",
    short: "Audio",
    description: "Convert, trim, join and clean up audio.",
    icon: AudioLines,
    gradient: "from-pink-500 to-rose-600",
    accent: "text-pink-600",
  },
  {
    key: "video",
    label: "Video Tools",
    short: "Video",
    description: "Convert, compress, trim and join video, and add subtitles.",
    icon: Film,
    gradient: "from-red-500 to-orange-600",
    accent: "text-red-600",
  },
  {
    key: "font",
    label: "Font Tools",
    short: "Fonts",
    description: "Convert fonts between TTF, OTF, WOFF and WOFF2.",
    icon: Type,
    gradient: "from-slate-500 to-slate-700",
    accent: "text-slate-600",
  },
  {
    key: "ai",
    label: "AI Tools",
    short: "AI Tools",
    description: "Ask questions about documents, make notes and quizzes, translate and more.",
    icon: Sparkles,
    gradient: "from-fuchsia-500 to-purple-600",
    accent: "text-fuchsia-600",
  },
  {
    key: "generator",
    label: "Generator Tools",
    short: "QR & Barcode",
    description: "Create QR codes and barcodes for links, Wi-Fi, payments, products and more.",
    icon: QrCode,
    gradient: "from-indigo-500 to-blue-600",
    accent: "text-indigo-600",
  },
  {
    key: "india",
    label: "India Tools",
    short: "India Tools",
    description: "Exam photos and signatures, ID cards on A4, GST invoices, rent receipts and resumes.",
    icon: IdCard,
    gradient: "from-orange-500 to-green-600",
    accent: "text-orange-600",
  },
  {
    key: "utility",
    label: "Quick Utilities",
    short: "Utilities",
    description: "Count words, make passwords, and convert units, CSV, JSON and Excel.",
    icon: Calculator,
    gradient: "from-teal-500 to-emerald-600",
    accent: "text-teal-600",
  },
];

export function getCategory(key: ToolCategory): CategoryInfo {
  return CATEGORIES.find((c) => c.key === key)!;
}

/** The category's own page. Fonts has a single tool, so it goes straight there. */
export function categoryHref(key: ToolCategory): string {
  return key === "font" ? "/font-converter" : `/tools/${key}`;
}
