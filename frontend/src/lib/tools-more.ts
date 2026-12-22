/**
 * The second half of the tool catalogue, spread into TOOLS (tools-registry.ts).
 * Where each one runs is declared here: `workspace` tools and the handlers in
 * lib/client-tools work in the browser; `serverWork` marks a workspace that
 * also sends something to the backend.
 */
import {
  AudioLines, BadgeIndianRupee, Braces, Crop, Diff, FileCheck2, FileImage, FileInput,
  FileMinus2, FileOutput, FileSearch, FileSpreadsheet, Files, FileText, Film, GraduationCap, Grid2x2,
  Highlighter, Home, IdCard, Images, KeyRound, LayoutGrid, LetterText, ListChecks, MapPinOff, MessageSquareText, Music,
  NotebookPen, PenTool, Presentation, Ruler, Scissors, ScanText, Shrink, Signature, SquareUserRound, Stamp, Subtitles,
  TextCursorInput, UserRoundCheck, VolumeX, Waves,
} from "lucide-react";
import type { Tool, ToolOption } from "./tools-registry";

const PDF = ["application/pdf"];
const PHOTO = ["image/jpeg", "image/png", "image/webp"];
const IMG = [...PHOTO, "image/gif", "image/bmp", "image/tiff"];
const HEIC = ["image/heic", "image/heif"];
const VIDEO = ["video/mp4", "video/webm", "video/quicktime", "video/x-msvideo", "video/x-matroska"];
const AUDIO = ["audio/mpeg", "audio/wav", "audio/ogg", "audio/flac", "audio/aac", "audio/mp4", "audio/x-m4a"];
const SUBS = ["application/x-subrip", "text/vtt"];
const XLSX = ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"];
const DOC_TEXT = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
];

const fixed = (name: string, value: string): ToolOption => ({
  type: "select", name, label: name, default: value, hidden: true, options: [{ label: value, value }],
});

const PAGE_OPTIONS: ToolOption[] = [
  {
    type: "select", name: "dpi", label: "Picture quality", default: "150",
    options: [
      { label: "Screen (96 DPI)", value: "96" },
      { label: "Standard (150 DPI)", value: "150" },
      { label: "Print (300 DPI)", value: "300" },
    ],
  },
  { type: "text", name: "pages", label: "Pages (empty = all)", placeholder: "1-3, 5" },
];

const PAPER_OPTIONS: ToolOption[] = [
  {
    type: "select", name: "page_size", label: "Page size", default: "a4",
    options: [
      { label: "A4", value: "a4" },
      { label: "US Letter", value: "letter" },
      { label: "Same as the picture", value: "fit" },
    ],
  },
  {
    type: "select", name: "orientation", label: "Direction", default: "auto",
    options: [
      { label: "Automatic", value: "auto" },
      { label: "Portrait", value: "portrait" },
      { label: "Landscape", value: "landscape" },
    ],
  },
  {
    type: "select", name: "margin", label: "Margin", default: "small",
    options: [
      { label: "None", value: "none" },
      { label: "Small", value: "small" },
      { label: "Large", value: "big" },
    ],
  },
];

const LANGUAGE: ToolOption = {
  type: "select", name: "language", label: "Write in", default: "auto",
  options: ["auto", "English", "Hindi", "Bengali", "Tamil", "Telugu", "Marathi", "Gujarati", "Kannada", "Malayalam", "Punjabi", "Urdu", "Spanish", "French"]
    .map((v) => ({ value: v, label: v === "auto" ? "Same as the document" : v })),
};

/** Languages installed with Tesseract on the server (backend/Dockerfile). */
export const OCR_LANGUAGES: { label: string; value: string }[] = [
  ["English", "eng"], ["Hindi + English", "hin+eng"], ["Bengali + English", "ben+eng"], ["Marathi + English", "mar+eng"],
  ["Tamil + English", "tam+eng"], ["Telugu + English", "tel+eng"], ["Gujarati + English", "guj+eng"],
  ["Kannada + English", "kan+eng"], ["Malayalam + English", "mal+eng"], ["Punjabi + English", "pan+eng"],
  ["Urdu + English", "urd+eng"], ["Spanish", "spa"], ["French", "fra"], ["German", "deu"],
].map(([label, value]) => ({ label, value }));

/** Defaults for tools that work in the page itself, without the upload step. */
const inPage = { accept: [] as string[], multiple: false, endpoint: "", actionLabel: "Open", resultType: "file" as const };

const AI_NOTE = {
  question: "Who reads my document?",
  answer:
    "Only the AI service. The text of your file is sent to our AI provider to create the answer, and the file is deleted from our server {retention}. Please don't upload documents you aren't allowed to share.",
};

export const MORE_TOOLS: Tool[] = [
  /* ── PDF ─────────────────────────────────────────────────── */
  {
    slug: "edit-pdf", title: "Edit PDF", category: "pdf", icon: TextCursorInput, ...inPage, workspace: "edit-pdf",
    description: "Add text, highlights, shapes, pictures and drawings, or change text that's already there.",
    longDescription:
      "Edit PDF opens your document right here. Click a line to rewrite it, type anywhere, highlight, draw, cover something in white, or add ticks, shapes and pictures. Your file stays on your device.",
    featured: true, popular: true,
    seo: {
      title: "Edit PDF Online Free — Add Text, Highlight & Draw",
      description: "Edit a PDF in your browser for free: add or change text, highlight, draw, add shapes and images. No watermark, and your file is never uploaded.",
      keywords: ["edit pdf", "pdf editor online", "add text to pdf", "highlight pdf", "write on pdf"],
    },
    steps: [
      { title: "Open your PDF", text: "It opens in your browser. Nothing is uploaded." },
      { title: "Make your changes", text: "Pick a tool above the page, then click or drag where you want it." },
      { title: "Save", text: "Download the edited PDF, without a watermark." },
    ],
    faqs: [
      { question: "Can I change text that is already in the PDF?", answer: "Yes. Choose “Change text” and click a line. The old line is covered and your new text is placed on top in a matching font. For scans there is no text to click, so cover it with white-out and type over it." },
      { question: "Does covering text delete it?", answer: "No. Text under a white-out box can still be found in the file. To remove private information for good, use Redact PDF." },
    ],
  },
  {
    slug: "sign-pdf", title: "Sign PDF", category: "pdf", icon: Signature, ...inPage, workspace: "sign-pdf",
    description: "Draw, type or upload your signature and place it on any page.",
    longDescription:
      "Sign PDF lets you draw your signature with a finger or mouse, type it, or use a photo of it. Place it anywhere, add the date and your name, and download the signed document. Nothing leaves your device.",
    featured: true, popular: true,
    seo: {
      title: "Sign PDF Online Free — Add a Signature to a PDF",
      description: "Sign a PDF for free in your browser. Draw, type or upload your signature, add the date and download. No watermark, and the file is never uploaded.",
      keywords: ["sign pdf", "add signature to pdf", "pdf signature online", "esign pdf free"],
    },
    steps: [
      { title: "Open your PDF", text: "It opens in your browser. Nothing is uploaded." },
      { title: "Create your signature", text: "Draw it, type it, or use a photo of it on white paper." },
      { title: "Place it and save", text: "Drag it into position, add the date if needed, and download." },
    ],
    faqs: [
      { question: "Is this a legally valid digital signature?", answer: "It puts a picture of your signature on the page, which is fine for many everyday documents. It isn't a certificate-based digital signature (such as a DSC or Aadhaar eSign). If a form asks for one of those, use a licensed provider." },
    ],
  },
  {
    slug: "organize-pdf", title: "Organize PDF Pages", category: "pdf", icon: LayoutGrid, ...inPage, workspace: "organize-pdf",
    description: "Reorder, rotate, delete and add pages by dragging thumbnails.",
    longDescription:
      "Organize PDF shows every page as a thumbnail. Drag them into a new order, turn pages the right way up, delete the ones you don't need, or add pages from other PDFs.",
    featured: true,
    seo: {
      title: "Organize PDF — Reorder, Rotate & Delete Pages Online Free",
      description: "Rearrange PDF pages by dragging, rotate or delete pages, and add pages from other PDFs. Free, private, and done in your browser.",
      keywords: ["organize pdf", "reorder pdf pages", "rearrange pdf", "move pdf pages"],
    },
  },
  {
    slug: "delete-pdf-pages", title: "Delete PDF Pages", category: "pdf", icon: FileMinus2, ...inPage, workspace: "delete-pdf-pages",
    description: "Click the pages you don't want and save the rest.",
    longDescription:
      "Delete PDF Pages shows your document as thumbnails. Click the pages to remove, or type their numbers, and download a clean copy without them.",
    seo: {
      title: "Delete Pages from a PDF Online Free",
      description: "Remove unwanted pages from a PDF for free. Click the pages, download the rest. No upload, no watermark.",
      keywords: ["delete pdf pages", "remove pages from pdf", "remove blank page pdf"],
    },
  },
  {
    slug: "extract-pdf-pages", title: "Extract PDF Pages", category: "pdf", icon: FileOutput, ...inPage, workspace: "extract-pdf-pages",
    description: "Pick the pages you need and save them as a new PDF.",
    longDescription:
      "Extract PDF Pages lets you choose pages by clicking thumbnails or typing a range, then saves them as one new PDF or as separate files.",
    seo: {
      title: "Extract Pages from a PDF Online Free",
      description: "Save selected pages of a PDF as a new file, or each page separately. Free, private, and done in your browser.",
      keywords: ["extract pdf pages", "save one page of pdf", "separate pdf pages"],
    },
  },
  {
    slug: "crop-pdf", title: "Crop PDF", category: "pdf", icon: Crop, ...inPage, workspace: "crop-pdf",
    description: "Trim margins or keep only part of each page.",
    longDescription:
      "Crop PDF lets you drag a frame over the page to cut away wide margins, scanner edges or everything but the label you need. Apply it to one page or to all of them.",
    seo: {
      title: "Crop PDF Online Free — Trim PDF Margins",
      description: "Crop PDF pages for free: drag a frame, apply it to one or all pages, and download. Useful for shipping labels and scans.",
      keywords: ["crop pdf", "trim pdf margins", "crop shipping label pdf", "cut pdf page"],
    },
    faqs: [{ question: "Is the cropped part removed from the file?", answer: "It is hidden, not deleted, which is how PDF cropping works everywhere. To remove private information for good, use Redact PDF." }],
  },
  {
    slug: "fill-pdf-form", title: "Fill PDF Form", category: "pdf", icon: FileInput, ...inPage, workspace: "fill-pdf-form",
    description: "Type into a PDF form, tick boxes and choose options, then save.",
    longDescription:
      "Fill PDF Form finds the boxes in your form and lets you type straight into them. Lock your answers when you're done so they can't be changed.",
    seo: {
      title: "Fill PDF Forms Online Free",
      description: "Fill in PDF forms for free in your browser. Type, tick, choose, and download the finished form. Nothing is uploaded.",
      keywords: ["fill pdf form", "fillable pdf online", "complete pdf form", "pdf form filler"],
    },
    faqs: [{ question: "My form has no boxes to type in. What now?", answer: "Some forms are only a picture of a form. Open the file in Edit PDF instead, where you can type and tick anywhere on the page." }],
  },
  {
    slug: "redact-pdf", title: "Redact PDF", category: "pdf", icon: Highlighter, ...inPage, workspace: "redact-pdf", serverWork: true,
    accept: PDF, endpoint: "/api/pdf/redact",
    description: "Black out private details so they're really gone.",
    longDescription:
      "Redact PDF permanently removes what you mark. Draw boxes over names, numbers or photos, or type words to black out everywhere. The text and picture underneath are deleted, along with the file's hidden author details.",
    seo: {
      title: "Redact PDF Online Free — Permanently Black Out Text",
      description: "Remove sensitive information from a PDF for good. Draw boxes or search for words. The text underneath is deleted, not just covered.",
      keywords: ["redact pdf", "black out text in pdf", "hide aadhaar number pdf", "remove sensitive information pdf"],
    },
    steps: [
      { title: "Open your PDF", text: "The pages are shown in your browser." },
      { title: "Mark what to remove", text: "Drag boxes over it, or type words and numbers to find on every page." },
      { title: "Redact and download", text: "Our server deletes the marked content and returns a clean file." },
    ],
    faqs: [{ question: "Can someone get the text back?", answer: "No. The marked text, pictures and drawings are deleted from the file and the page is rebuilt without them. Check the result before you share it, in case a detail also appears somewhere you didn't mark." }],
  },
  {
    slug: "compare-pdf", title: "Compare PDFs", category: "pdf", icon: Diff, ...inPage, workspace: "compare-pdf",
    description: "See exactly what changed between two versions of a document.",
    longDescription:
      "Compare PDFs puts two versions side by side. Added words are green, removed words are red, and a picture view marks anything that moved or changed on the page.",
    seo: {
      title: "Compare Two PDF Files Online Free — Find Differences",
      description: "Compare two PDFs for free and see every added, removed or changed word. Works in your browser, so contracts stay private.",
      keywords: ["compare pdf", "pdf difference checker", "find changes between two pdfs"],
    },
  },
  {
    slug: "pdf-to-jpg", title: "PDF to JPG", category: "pdf", icon: FileImage, accept: PDF, multiple: false,
    endpoint: "/api/pdf/to-images", actionLabel: "Convert to JPG", resultType: "file",
    description: "Turn every page of a PDF into a JPG picture.",
    longDescription: "PDF to JPG saves each page as a clear picture that you can share on WhatsApp, upload to a form, or put in a presentation. Choose the quality and the pages you need.",
    featured: true, popular: true, options: [fixed("target", "jpg"), ...PAGE_OPTIONS],
    seo: {
      title: "PDF to JPG — Convert PDF Pages to Images Free",
      description: "Convert PDF to JPG online for free. Every page becomes a sharp picture, up to 300 DPI. No watermark, and it works on your phone.",
      keywords: ["pdf to jpg", "pdf to image", "convert pdf to jpeg", "save pdf as picture"],
    },
  },
  {
    slug: "pdf-to-png", title: "PDF to PNG", category: "pdf", icon: FileImage, accept: PDF, multiple: false,
    endpoint: "/api/pdf/to-images", actionLabel: "Convert to PNG", resultType: "file",
    description: "Turn PDF pages into sharp, lossless PNG pictures.",
    longDescription: "PDF to PNG saves each page without compression marks, which suits diagrams, screenshots and small text.",
    options: [fixed("target", "png"), ...PAGE_OPTIONS],
    seo: {
      title: "PDF to PNG — Lossless Page Images Free",
      description: "Convert PDF pages to PNG pictures online for free, up to 300 DPI. Crisp text and diagrams, only the pages you need, no watermark.",
      keywords: ["pdf to png", "pdf page to image", "high resolution pdf to png"],
    },
  },
  {
    slug: "jpg-to-pdf", title: "JPG to PDF", category: "pdf", icon: Images, accept: [...IMG, ...HEIC], multiple: true,
    endpoint: "/api/pdf/from-images", actionLabel: "Create PDF", resultType: "file",
    description: "Put photos and scans into one PDF, in the order you choose.",
    longDescription: "JPG to PDF joins your photos into a single document. Drag them into order, pick a page size and margin, and download one tidy PDF.",
    featured: true, popular: true, options: PAPER_OPTIONS,
    seo: {
      title: "JPG to PDF — Convert Photos to PDF Free",
      description: "Convert JPG and other images to one PDF online for free. Choose the order, page size and margins. Works on any phone, no watermark.",
      keywords: ["jpg to pdf", "image to pdf", "photo to pdf", "convert pictures to pdf"],
    },
  },
  {
    slug: "png-to-pdf", title: "PNG to PDF", category: "pdf", icon: Images, accept: ["image/png"], multiple: true,
    endpoint: "/api/pdf/from-images", actionLabel: "Create PDF", resultType: "file",
    description: "Combine PNG images and screenshots into one PDF.",
    longDescription: "PNG to PDF collects your screenshots and graphics into one document. See-through areas become white, so nothing turns black when printed.",
    options: PAPER_OPTIONS,
    seo: {
      title: "PNG to PDF — Combine Screenshots into a PDF Free",
      description: "Turn PNG images and screenshots into a single PDF online for free. Set the order and page size. No watermark.",
      keywords: ["png to pdf", "screenshots to pdf", "combine png into pdf"],
    },
  },
  {
    slug: "compress-pdf-to-100kb", title: "Compress PDF to 100 KB", category: "pdf", icon: Shrink, accept: PDF, multiple: false,
    endpoint: "/api/pdf/compress", actionLabel: "Compress PDF", resultType: "file",
    description: "Get a PDF under the size limit an online form asks for.",
    longDescription: "Many application forms refuse anything over 100 KB. Set the limit you need, and this tool lowers picture quality step by step until the file fits.",
    options: [{ type: "number", name: "target_kb", label: "Largest size allowed (KB)", default: 100, min: 10, max: 50000 }],
    seo: {
      title: "Compress PDF to 100 KB Online Free",
      description: "Reduce a PDF to 100 KB, 200 KB or any size you set, free. Made for application forms with strict upload limits.",
      keywords: ["compress pdf to 100kb", "pdf size reducer 100 kb", "reduce pdf size to 200 kb", "pdf under 100kb"],
    },
    faqs: [{ question: "What if my PDF can't get that small?", answer: "Long scans may not fit in 100 KB. You then get the smallest version we could make, with a note saying so. Splitting the file or deleting pages usually solves it." }],
  },
  {
    slug: "pdf-to-ppt", title: "PDF to PowerPoint", category: "document", icon: Presentation, accept: PDF, multiple: false,
    endpoint: "/api/document/pdf-to-ppt", actionLabel: "Convert to PowerPoint", resultType: "file",
    description: "Turn each PDF page into a slide with text you can edit.",
    longDescription: "PDF to PowerPoint makes one slide per page. The design becomes the background and the words become real text boxes, so you can fix a typo or translate a slide.",
    featured: true,
    seo: {
      title: "PDF to PowerPoint — Convert PDF to PPTX Free",
      description: "Convert PDF to an editable PowerPoint file online for free. One slide per page, with real text boxes. Works with Google Slides too.",
      keywords: ["pdf to ppt", "pdf to powerpoint", "pdf to pptx", "convert pdf to slides"],
    },
    faqs: [{ question: "Is everything editable?", answer: "The text is. Pictures, charts and lines stay in the slide background exactly as they looked in the PDF. Scanned pages have no text, so they become picture slides." }],
  },

  /* ── OCR ─────────────────────────────────────────────────── */
  {
    slug: "ocr-pdf", title: "Searchable PDF (OCR)", category: "ocr", icon: ScanText, accept: PDF, multiple: false,
    endpoint: "/api/ocr/searchable-pdf", actionLabel: "Make it searchable", resultType: "file",
    description: "Make a scanned PDF searchable, so you can select and copy its text.",
    longDescription: "OCR PDF reads the words in a scan and adds them as an invisible layer. The pages look the same, but you can now search, select and copy. It reads English, Hindi, Bengali, Tamil and more.",
    featured: true,
    options: [
      { type: "select", name: "lang", label: "Language in the document", default: "eng", options: OCR_LANGUAGES },
      { type: "toggle", name: "force", label: "Redo pages that already have text", default: false },
    ],
    seo: {
      title: "OCR PDF — Make Scanned PDFs Searchable Free",
      description: "Turn scanned PDFs into searchable, copyable documents online for free. Supports English, Hindi, Bengali, Tamil, Telugu and more.",
      keywords: ["ocr pdf", "searchable pdf", "scanned pdf to searchable pdf", "hindi ocr pdf"],
    },
  },

  /* ── Image ───────────────────────────────────────────────── */
  {
    slug: "heic-to-jpg", title: "HEIC to JPG", category: "image", icon: FileImage, accept: HEIC, multiple: true,
    endpoint: "/api/image/convert", actionLabel: "Convert to JPG", resultType: "file",
    description: "Open iPhone photos anywhere by turning them into JPG.",
    longDescription: "HEIC to JPG converts the photos your iPhone takes into the format every computer, website and form accepts. Add as many as you like.",
    featured: true, popular: true, options: [fixed("target", "jpg")],
    seo: {
      title: "HEIC to JPG — Convert iPhone Photos Free",
      description: "Convert HEIC photos from an iPhone to JPG online for free. Several at once, full resolution, no watermark.",
      keywords: ["heic to jpg", "convert iphone photo to jpg", "heic converter", "open heic file"],
    },
  },
  {
    slug: "crop-image", title: "Crop Image", category: "image", icon: Crop, ...inPage, workspace: "crop-image",
    description: "Cut a photo to any shape: free, square, 16:9, circle or exact pixels.",
    longDescription: "Crop Image lets you drag a frame, choose a ready-made shape for Instagram, YouTube or print, turn or flip the photo, and save it. Your photo stays on your device.",
    featured: true,
    seo: {
      title: "Crop Image Online Free — Square, Circle & Custom Sizes",
      description: "Crop photos online for free. Square, circle, 16:9, 4:5 or any size. Rotate, flip and download. Nothing is uploaded.",
      keywords: ["crop image", "crop photo online", "circle crop", "square photo crop"],
    },
  },
  {
    slug: "compress-image-to-kb", title: "Compress Image to an Exact Size", category: "image", icon: Shrink, accept: [...IMG, ...HEIC], multiple: true,
    endpoint: "/api/image/compress-to-size", actionLabel: "Compress", resultType: "file",
    description: "Get a photo under 20 KB, 50 KB, 100 KB or any limit.",
    longDescription: "Set the largest size a form accepts, and get the best-looking photo that fits. Quality is lowered first, and the dimensions only if they have to be.",
    featured: true, popular: true,
    options: [{ type: "number", name: "target_kb", label: "Largest size allowed (KB)", default: 50, min: 3, max: 20000 }],
    seo: {
      title: "Compress Image to an Exact KB Size Free",
      description: "Compress a JPG or PNG to 20 KB, 50 KB, 100 KB or any size online for free. Made for application forms.",
      keywords: ["compress image to kb", "resize image to 50kb", "reduce photo size in kb", "image size reducer in kb"],
    },
  },
  ...([20, 50, 100] as const).map((kb): Tool => ({
    slug: `compress-image-to-${kb}kb`, title: `Compress Image to ${kb} KB`, category: "image", icon: Shrink, accept: [...IMG, ...HEIC], multiple: true,
    endpoint: "/api/image/compress-to-size", actionLabel: `Compress to ${kb} KB`, resultType: "file",
    description: {
      20: "Bring a signature or small photo under 20 KB.",
      50: "Bring a photo under 50 KB for exam and job forms.",
      100: "Bring a photo or scan under 100 KB and keep it clear.",
    }[kb],
    longDescription: {
      20: "20 KB is a common limit for signatures on exam forms. Add your picture and get the clearest version that still fits. For a whole phone photo, crop it first with Crop Image so the detail goes where it matters.",
      50: "50 KB is a common limit for passport-style photos on bank and exam forms. Add your photo and get the clearest version that still fits.",
      100: "100 KB leaves enough room for a clear photo or a readable scan. Add your picture and get the best quality that still fits.",
    }[kb],
    options: [{ type: "number", name: "target_kb", label: "Largest size allowed (KB)", default: kb, min: 3, max: 20000 }],
    seo: {
      title: `Compress Image to ${kb} KB Online Free (JPG, PNG)`,
      description: `Reduce any photo to ${kb} KB or less online for free. The best quality that fits, in your browser, with no watermark.`,
      keywords: [`compress image to ${kb}kb`, `resize image to ${kb}kb`, `jpg to ${kb}kb`, `photo size reducer ${kb}kb`],
    },
  })),
  {
    slug: "passport-photo-maker", title: "Passport Photo Maker", category: "image", icon: SquareUserRound, ...inPage, workspace: "passport-photo", serverWork: true,
    description: "Make passport and visa photos at home, with a print sheet.",
    longDescription: "Passport Photo Maker sizes your photo for India, the US, the UK, Schengen, Canada and more. Line up your face with the guide, whiten the background if needed, and print a sheet of copies.",
    featured: true, popular: true,
    seo: {
      title: "Passport Photo Maker Online Free — Print at Home",
      description: "Make passport and visa size photos online for free. Correct sizes for India, US, UK and more, white background, and a ready-to-print sheet.",
      keywords: ["passport photo maker", "passport size photo online", "visa photo", "2x2 photo", "35x45 mm photo"],
    },
    faqs: [
      { question: "Will my photo be accepted?", answer: "The size will match what you pick, but offices also check lighting, expression, glasses and how recent the photo is. Read the current rules on the official website before you submit." },
      { question: "Is my photo uploaded?", answer: "Cropping and printing happen in your browser. Your photo goes to our server only if you choose “Make the background white”, and it is deleted {retention}." },
    ],
  },
  {
    slug: "svg-to-png", title: "SVG to PNG", category: "image", icon: FileImage, accept: ["image/svg+xml"], multiple: true, browserOnly: true,
    endpoint: "", actionLabel: "Convert to PNG", resultType: "file",
    description: "Turn SVG logos and icons into PNG at any size.",
    longDescription: "SVG to PNG draws your vector file at the width you choose, so logos stay sharp. Keep the background see-through or make it white.",
    options: [
      { type: "number", name: "width", label: "Width in pixels", default: 1024, min: 16, max: 8192 },
      {
        type: "select", name: "background", label: "Background", default: "transparent",
        options: [{ label: "See-through", value: "transparent" }, { label: "White", value: "white" }],
      },
    ],
    seo: {
      title: "SVG to PNG — Convert SVG at Any Size Free",
      description: "Convert SVG to PNG online for free, up to 8192 pixels wide, with a transparent or white background. Runs in your browser.",
      keywords: ["svg to png", "convert svg", "svg to image", "svg to transparent png"],
    },
  },
  {
    slug: "watermark-image", title: "Watermark Image", category: "image", icon: Stamp, accept: PHOTO, multiple: true, browserOnly: true,
    endpoint: "", actionLabel: "Add watermark", resultType: "file",
    description: "Put your name or logo text on photos, one or many at once.",
    longDescription: "Watermark Image adds your text across the whole photo or in a corner. Set the size, strength and colour, and do a full batch in one go.",
    options: [
      { type: "text", name: "text", label: "Watermark text", placeholder: "© Your name" },
      {
        type: "select", name: "position", label: "Position", default: "tile",
        options: [
          { label: "All over the photo", value: "tile" }, { label: "Centre", value: "center" },
          { label: "Bottom right", value: "bottom-right" }, { label: "Bottom left", value: "bottom-left" },
          { label: "Top right", value: "top-right" }, { label: "Top left", value: "top-left" },
        ],
      },
      {
        type: "select", name: "size", label: "Size", default: "medium",
        options: [{ label: "Small", value: "small" }, { label: "Medium", value: "medium" }, { label: "Large", value: "large" }],
      },
      {
        type: "select", name: "color", label: "Colour", default: "white",
        options: [{ label: "White", value: "white" }, { label: "Black", value: "black" }],
      },
      { type: "number", name: "opacity", label: "Strength (%)", default: 35, min: 5, max: 100 },
    ],
    seo: {
      title: "Add Watermark to Photos Online Free",
      description: "Watermark one photo or a whole batch for free. Choose the text, position, size and strength. Photos never leave your device.",
      keywords: ["watermark image", "add watermark to photo", "photo watermark online", "batch watermark"],
    },
  },
  {
    slug: "remove-image-metadata", title: "Remove Photo Location & Data", category: "image", icon: MapPinOff, accept: PHOTO, multiple: true, browserOnly: true,
    endpoint: "", actionLabel: "Remove hidden data", resultType: "file",
    description: "Delete the GPS location and camera details hidden in photos.",
    longDescription: "Photos can carry the exact place and time they were taken. This tool removes that hidden data without changing a single pixel, so you can share a photo without sharing your address.",
    seo: {
      title: "Remove Location from Photos — EXIF Remover Free",
      description: "Remove GPS location, camera details and other EXIF data from photos for free. No quality loss, and photos never leave your device.",
      keywords: ["remove location from photo", "exif remover", "remove metadata from image", "delete gps from photo"],
    },
    faqs: [{ question: "Does it lower the quality?", answer: "No. The picture data is copied exactly as it is. Only the hidden notes around it are left out." }],
  },
  {
    slug: "photo-collage", title: "Photo Collage Maker", category: "image", icon: Grid2x2, ...inPage, multiple: true, workspace: "photo-collage",
    description: "Arrange 2 to 9 photos in one picture, ready to post or print.",
    longDescription: "Photo Collage Maker places your photos in a neat layout. Change the shape, spacing, corners and background, drag photos to frame them, and save in high quality.",
    seo: {
      title: "Photo Collage Maker Online Free",
      description: "Make a photo collage for free in your browser. Choose a layout, spacing and background, then download in high resolution. No watermark.",
      keywords: ["photo collage maker", "collage online free", "join photos together", "combine two photos"],
    },
  },

  /* ── Video & audio ───────────────────────────────────────── */
  {
    slug: "compress-video", title: "Compress Video", category: "video", icon: Shrink, accept: VIDEO, multiple: false,
    endpoint: "/api/video/compress", actionLabel: "Compress video", resultType: "file",
    description: "Make a video small enough to send or upload.",
    longDescription: "Compress Video shrinks clips for WhatsApp, email and upload forms. Choose a quality, or type the size you need and we'll work out the rest.",
    featured: true, popular: true,
    options: [
      {
        type: "select", name: "level", label: "Quality", default: "balanced",
        options: [
          { label: "Best quality", value: "high" }, { label: "Balanced (recommended)", value: "balanced" },
          { label: "Smallest file", value: "small" },
        ],
      },
      {
        type: "select", name: "resolution", label: "Resolution", default: "keep",
        options: [
          { label: "Keep as it is", value: "keep" }, { label: "1080p", value: "1080" }, { label: "720p", value: "720" },
          { label: "480p", value: "480" }, { label: "360p", value: "360" },
        ],
      },
      { type: "number", name: "target_mb", label: "Or fit within (MB)", default: "", min: 1, max: 1000, placeholder: "e.g. 16", help: "Leave empty to use the quality above." },
    ],
    seo: {
      title: "Compress Video Online Free — For WhatsApp & Email",
      description: "Reduce video size online for free. Pick a quality or a target size such as 16 MB for WhatsApp. No watermark.",
      keywords: ["compress video", "reduce video size", "video compressor for whatsapp", "compress mp4"],
    },
  },
  {
    slug: "trim-video", title: "Trim Video", category: "video", icon: Scissors, accept: VIDEO, multiple: false,
    endpoint: "/api/video/trim", actionLabel: "Trim video", resultType: "file",
    description: "Keep only the part of a video you need.",
    longDescription: "Trim Video cuts the start and end off a clip at the exact second. Type the times, and download the part that matters.",
    featured: true,
    options: [
      { type: "text", name: "start", label: "Start at", placeholder: "0:05", help: "Minutes:seconds, or just seconds." },
      { type: "text", name: "end", label: "End at", placeholder: "1:30", help: "Leave empty to keep the rest." },
    ],
    seo: {
      title: "Trim Video Online Free — Cut MP4 & MOV Clips",
      description: "Cut a video to the exact part you need, online and free. Works with MP4, MOV, WebM and more. No watermark.",
      keywords: ["trim video", "cut video online", "video cutter", "shorten video"],
    },
  },
  {
    slug: "merge-videos", title: "Merge Videos", category: "video", icon: Film, accept: VIDEO, multiple: true,
    endpoint: "/api/video/merge", actionLabel: "Join videos", resultType: "file",
    description: "Join several clips into one video, in your order.",
    longDescription: "Merge Videos joins clips one after another. Drag them into order. Clips of a different shape are fitted into the first one's frame, so nothing gets stretched.",
    seo: {
      title: "Merge Videos Online Free — Join Clips into One",
      description: "Join video clips into one MP4 online for free. Mix MP4, MOV and WebM, choose the order, and download without a watermark.",
      keywords: ["merge videos", "join videos online", "combine video clips", "video joiner"],
    },
  },
  {
    slug: "mute-video", title: "Mute Video", category: "video", icon: VolumeX, accept: VIDEO, multiple: false,
    endpoint: "/api/video/mute", actionLabel: "Remove sound", resultType: "file",
    description: "Remove the sound from a video without losing quality.",
    longDescription: "Mute Video takes the sound out and leaves the picture exactly as it was. It takes only a few seconds, because the video isn't re-encoded.",
    seo: {
      title: "Mute Video Online Free — Remove Audio from Video",
      description: "Remove the sound from a video online for free. Takes seconds, keeps the picture quality exactly the same, and adds no watermark.",
      keywords: ["mute video", "remove audio from video", "remove sound from mp4"],
    },
  },
  {
    slug: "add-subtitles-to-video", title: "Add Subtitles to Video", category: "video", icon: Subtitles, accept: [...VIDEO, ...SUBS], multiple: true,
    endpoint: "/api/video/burn-subtitles", actionLabel: "Add subtitles", resultType: "file",
    description: "Burn an SRT or VTT file into the picture so everyone sees it.",
    longDescription: "Add your video and its subtitle file, and get one video with the words always visible. Useful for Instagram, WhatsApp and TVs that ignore separate subtitle files. Hindi, Bengali, Tamil and other scripts work too.",
    options: [
      {
        type: "select", name: "size", label: "Text size", default: "medium",
        options: [{ label: "Small", value: "small" }, { label: "Medium", value: "medium" }, { label: "Large", value: "large" }],
      },
      {
        type: "select", name: "position", label: "Position", default: "bottom",
        options: [{ label: "Bottom", value: "bottom" }, { label: "Top", value: "top" }],
      },
    ],
    seo: {
      title: "Add Subtitles to Video Online Free (SRT, VTT)",
      description: "Burn SRT or VTT subtitles into a video online for free. Always visible on any phone, TV or social app. No watermark.",
      keywords: ["add subtitles to video", "burn subtitles", "hardcode srt", "merge srt with mp4"],
    },
    faqs: [{ question: "I don't have a subtitle file. Can you make one?", answer: "Yes. Use the AI Subtitle Generator first. It listens to the video and gives you an SRT file to use here." }],
  },
  {
    slug: "mp4-to-mp3", title: "MP4 to MP3", category: "audio", icon: Music, accept: VIDEO, multiple: false,
    endpoint: "/api/audio/convert", actionLabel: "Get the MP3", resultType: "file",
    description: "Save the sound of a video as an MP3.",
    longDescription: "MP4 to MP3 takes the sound out of a video, so you can listen to a lecture, talk or voice recording without the picture. MOV, WebM, AVI and MKV work too.",
    featured: true, popular: true, options: [fixed("target", "mp3")],
    seo: {
      title: "MP4 to MP3 — Extract Audio from Video Free",
      description: "Convert MP4 and other videos to MP3 online for free. High quality, no watermark, nothing to install.",
      keywords: ["mp4 to mp3", "video to mp3", "extract audio from video", "video to audio converter"],
    },
    faqs: [{ question: "Can I use a YouTube link?", answer: "No, only files you already have. Please convert only recordings you made or have permission to use." }],
  },
  {
    slug: "trim-audio", title: "Trim Audio", category: "audio", icon: Scissors, accept: AUDIO, multiple: false,
    endpoint: "/api/audio/trim", actionLabel: "Trim audio", resultType: "file",
    description: "Cut a song or recording to the part you need.",
    longDescription: "Trim Audio keeps only the seconds you choose. Good for ringtones, voice notes and removing silence at the start.",
    options: [
      { type: "text", name: "start", label: "Start at", placeholder: "0:15", help: "Minutes:seconds, or just seconds." },
      { type: "text", name: "end", label: "End at", placeholder: "0:45", help: "Leave empty to keep the rest." },
    ],
    seo: {
      title: "Trim Audio Online Free — MP3 Cutter & Ringtone Maker",
      description: "Cut MP3, WAV and M4A files online for free. Type the start and end second to make a ringtone or remove silence. No watermark.",
      keywords: ["mp3 cutter", "trim audio", "cut audio online", "ringtone maker"],
    },
  },
  {
    slug: "merge-audio", title: "Merge Audio", category: "audio", icon: AudioLines, accept: AUDIO, multiple: true,
    endpoint: "/api/audio/merge", actionLabel: "Join audio", resultType: "file",
    description: "Join songs or recordings into one MP3.",
    longDescription: "Merge Audio plays your files one after another in a single MP3. Drag them into order first. Different formats can be mixed.",
    seo: {
      title: "Merge Audio Files Online Free — Join MP3s",
      description: "Join MP3, WAV, M4A and other audio files into one MP3, online and free. Mix formats, drag them into order and download.",
      keywords: ["merge audio", "join mp3 files", "combine audio online", "audio joiner"],
    },
  },
  {
    slug: "remove-background-noise", title: "Remove Background Noise", category: "audio", icon: Waves, accept: [...AUDIO, ...VIDEO], multiple: false,
    endpoint: "/api/audio/remove-noise", actionLabel: "Clean the sound", resultType: "file",
    description: "Reduce fan, traffic and hiss in recordings and videos.",
    longDescription: "Remove Background Noise quiets steady sounds such as fans, air conditioners and hiss, so voices are easier to hear. It works on audio files and directly on videos.",
    options: [
      {
        type: "select", name: "strength", label: "Strength", default: "medium",
        options: [{ label: "Light", value: "light" }, { label: "Medium", value: "medium" }, { label: "Strong", value: "strong" }],
      },
    ],
    seo: {
      title: "Remove Background Noise from Audio & Video Free",
      description: "Clean up recordings online for free. Reduce fan noise, hiss and hum in audio or video files. No watermark.",
      keywords: ["remove background noise", "audio noise reduction", "clean audio online", "noise remover"],
    },
    faqs: [{ question: "Can it remove music or other people talking?", answer: "No. It works on steady background sounds. Voices and music change all the time, so they stay. If the result sounds hollow, use a lighter setting." }],
  },

  /* ── India ───────────────────────────────────────────────── */
  {
    slug: "exam-photo-resizer", title: "Exam Photo Resizer", category: "india", icon: GraduationCap, ...inPage, workspace: "exam-photo",
    description: "Photo in the right size and KB for UPSC, NEET, JEE, IBPS, GATE and more.",
    longDescription: "Pick your exam, frame your face, and get a photo with the right pixels and file size for the form. Every number can be changed, in case your notice asks for something else.",
    featured: true, popular: true,
    seo: {
      title: "Exam Photo Resizer — UPSC, NEET, JEE, IBPS, GATE Free",
      description: "Resize your photo for exam forms online for free: UPSC, NEET, JEE Main, IBPS, GATE and custom sizes in KB and pixels.",
      keywords: ["exam photo resizer", "upsc photo size", "neet photo resize", "photo resize for application form", "ibps photo 200x230"],
    },
    faqs: [
      { question: "Are these the official numbers?", answer: "They come from the 2026 and 2027 notices, last checked in December 2026. Exam bodies change them without warning, so compare them with your own notice before you upload." },
      { question: "Where is the SSC photo option?", answer: "SSC and RRB NTPC now take your photo live through the form or app, so there is no photo file to upload. You still upload a signature, which you can make in the Signature Resizer." },
    ],
  },
  {
    slug: "signature-resizer", title: "Signature Resizer", category: "india", icon: PenTool, ...inPage, workspace: "signature-resizer",
    description: "Signature for SSC, UPSC, NEET, JEE and bank forms, in the right KB.",
    longDescription: "Take a photo of your signature on white paper, crop it, clean the background, and get a file that fits the form. Presets for SSC, UPSC, NEET, JEE, IBPS, RRB and GATE.",
    featured: true,
    seo: {
      title: "Signature Resizer — 10 to 20 KB for SSC, UPSC, IBPS Free",
      description: "Resize a signature for exam and bank forms online for free. SSC 10–20 KB, UPSC, NEET, JEE, IBPS, RRB and GATE presets.",
      keywords: ["signature resizer", "ssc signature size 10 to 20 kb", "signature resize online", "signature size for upsc"],
    },
    faqs: [{ question: "Are these the official numbers?", answer: "They come from the 2026 and 2027 notices, last checked in December 2026. Compare them with your own notice before you upload, because they do change." }],
  },
  {
    slug: "id-card-to-a4", title: "ID Card on One A4 Page", category: "india", icon: IdCard, ...inPage, workspace: "id-card",
    description: "Front and back of Aadhaar, PAN or any card on one page, ready to print.",
    longDescription: "Add a photo of each side, line up the corners, and get one A4 page at the real card size. You can also print a purpose across it, such as “For SIM card only”, to stop misuse.",
    featured: true, popular: true,
    seo: {
      title: "Aadhaar Front and Back on One A4 Page — Free",
      description: "Put both sides of an Aadhaar, PAN, voter ID or licence on one A4 page for free. Real card size, PDF or JPG, never uploaded.",
      keywords: ["aadhaar front and back in one page", "id card a4 print", "pan card print a4", "id card photocopy online"],
    },
    faqs: [{ question: "Is it safe to use my Aadhaar here?", answer: "Your card is handled only in your browser and is never sent to our server. If a full number isn't needed, use the masked Aadhaar from the UIDAI website." }],
  },
  {
    slug: "gst-invoice-maker", title: "GST Invoice Maker", category: "india", icon: BadgeIndianRupee, ...inPage, workspace: "gst-invoice",
    description: "Create a GST invoice PDF with CGST, SGST and IGST worked out for you.",
    longDescription: "Fill in your business, your customer and the items. The tax split, totals and amount in words are worked out for you, and you get a clean PDF with your logo and a UPI code.",
    featured: true, popular: true,
    seo: {
      title: "GST Invoice Maker — Free Invoice Generator (PDF)",
      description: "Make GST invoices online for free. CGST/SGST/IGST worked out, HSN codes, amount in words, logo and UPI QR. Your data stays on your device.",
      keywords: ["gst invoice maker", "gst bill format", "invoice generator india", "free gst invoice pdf"],
    },
    faqs: [
      { question: "Is my invoice stored anywhere?", answer: "Only in this browser, so your business details are filled in next time. Nothing is sent to us. Use “Clear” to delete them." },
      { question: "Does it create an e-invoice?", answer: "No. If your turnover means you must issue e-invoices, you still need an IRN from the government portal. This tool makes the PDF for everyone else, and doesn't replace advice from your accountant." },
    ],
  },
  {
    slug: "rent-receipt-maker", title: "Rent Receipt Maker", category: "india", icon: Home, ...inPage, workspace: "rent-receipt",
    description: "Monthly rent receipts for HRA, for a whole year at once.",
    longDescription: "Enter the rent, address and names once, choose the months, and get printable receipts for your HRA claim. There is space for the signature and, where needed, a revenue stamp.",
    seo: {
      title: "Rent Receipt Generator for HRA — Free PDF",
      description: "Generate monthly rent receipts for HRA online for free. A full year in one PDF, with PAN, amount in words and space for a revenue stamp.",
      keywords: ["rent receipt generator", "rent receipt for hra", "house rent receipt pdf", "rent slip format"],
    },
    faqs: [
      { question: "When do I need my landlord's PAN?", answer: "When the rent is more than ₹1,00,000 in a year. Your employer will ask for it with the receipts." },
      { question: "When is a revenue stamp needed?", answer: "Usually when more than ₹5,000 is paid in cash for one receipt. Payments by bank transfer, UPI or cheque don't normally need one." },
    ],
  },
  {
    slug: "resume-builder", title: "Resume Builder", category: "india", icon: UserRoundCheck, ...inPage, workspace: "resume-builder",
    description: "Fill in the form and get a clean, one-column PDF resume.",
    longDescription: "Resume Builder turns your details into a tidy PDF that people and hiring software can both read. Choose a style and colour, watch the preview, and download. Your draft stays in this browser.",
    featured: true,
    seo: {
      title: "Free Resume Builder — ATS-Friendly PDF, No Watermark",
      description: "Make a resume or CV online for free. Simple form, live preview, ATS-friendly PDF, no watermark. Suits freshers and experienced people.",
      keywords: ["resume builder free", "cv maker", "resume for freshers", "ats friendly resume", "biodata maker"],
    },
  },

  /* ── AI ──────────────────────────────────────────────────── */
  {
    slug: "chat-with-pdf", title: "Chat with PDF", category: "ai", icon: MessageSquareText, ...inPage, workspace: "chat-with-pdf", serverWork: true,
    accept: DOC_TEXT, endpoint: "/api/ai/chat/open",
    description: "Ask questions about a document and get answers with page numbers.",
    longDescription: "Upload a report, contract or textbook and ask about it in your own words, in any language. Every answer says which page it came from, so you can check it.",
    featured: true, popular: true,
    seo: {
      title: "Chat with PDF — Ask Questions About Any Document Free",
      description: "Ask a PDF questions and get answers with page numbers. Free, in any language. For study notes, contracts, manuals and reports.",
      keywords: ["chat with pdf", "ask pdf", "pdf ai", "talk to pdf", "ai pdf reader"],
    },
    steps: [
      { title: "Add your document", text: "PDF, Word or text. It is uploaded over an encrypted connection." },
      { title: "Ask anything", text: "Type a question, or start with one we suggest." },
      { title: "Check the page", text: "Answers name the page they came from. AI can be wrong, so check what matters." },
    ],
    faqs: [AI_NOTE],
  },
  {
    slug: "pdf-to-notes", title: "AI Notes from PDF", category: "ai", icon: NotebookPen, accept: DOC_TEXT, multiple: false,
    endpoint: "/api/ai/notes", actionLabel: "Write notes", resultType: "text",
    description: "Turn a chapter or lecture PDF into revision notes.",
    longDescription: "AI Notes reads your document and writes organised study notes with the main points, definitions, dates and formulas. Choose how long they should be and which language to use.",
    options: [
      {
        type: "select", name: "length", label: "Length", default: "standard",
        options: [{ label: "Short", value: "short" }, { label: "Standard", value: "standard" }, { label: "Detailed", value: "detailed" }],
      },
      LANGUAGE,
    ],
    seo: {
      title: "AI Notes Maker — PDF to Study Notes Free",
      description: "Turn any PDF, Word or text file into clear study notes with AI, free. Short or detailed, in English, Hindi and more.",
      keywords: ["pdf to notes", "ai notes maker", "study notes generator", "notes from pdf"],
    },
    faqs: [AI_NOTE],
  },
  {
    slug: "pdf-to-quiz", title: "AI Quiz from PDF", category: "ai", icon: ListChecks, accept: DOC_TEXT, multiple: false,
    endpoint: "/api/ai/quiz", actionLabel: "Make a quiz", resultType: "text",
    description: "Get practice questions with answers from any document.",
    longDescription: "AI Quiz writes multiple-choice, true-or-false or short questions from your own study material, with an answer key at the end. Good for revision and for teachers.",
    options: [
      {
        type: "select", name: "kind", label: "Question type", default: "mcq",
        options: [
          { label: "Multiple choice", value: "mcq" }, { label: "True or false", value: "truefalse" }, { label: "Short answers", value: "short" },
        ],
      },
      { type: "number", name: "count", label: "How many questions", default: 10, min: 3, max: 30 },
      {
        type: "select", name: "level", label: "Difficulty", default: "medium",
        options: [{ label: "Easy", value: "easy" }, { label: "Medium", value: "medium" }, { label: "Hard", value: "hard" }],
      },
      LANGUAGE,
    ],
    seo: {
      title: "AI Quiz Generator — MCQs from PDF Free",
      description: "Create MCQs, true-or-false and short questions from a PDF with AI, free. Includes an answer key. For students and teachers.",
      keywords: ["quiz from pdf", "mcq generator from pdf", "ai question generator", "practice questions from notes"],
    },
    faqs: [AI_NOTE],
  },
  {
    slug: "handwriting-to-text", title: "Handwriting to Text", category: "ai", icon: LetterText, accept: [...PHOTO, ...HEIC, "application/pdf"], multiple: false,
    endpoint: "/api/ai/handwriting", actionLabel: "Read the handwriting", resultType: "text",
    description: "Turn photos of handwritten notes into text you can edit.",
    longDescription: "Take a clear photo of a handwritten page and get typed text back. It reads English, Hindi and many other languages, and marks words it can't make out.",
    featured: true,
    seo: {
      title: "Handwriting to Text Converter Online Free",
      description: "Convert handwritten notes to typed text with AI, free. Works from a photo or a scanned PDF, in English, Hindi and more.",
      keywords: ["handwriting to text", "convert handwritten notes to text", "handwriting ocr", "hindi handwriting to text"],
    },
    faqs: [AI_NOTE],
  },
  {
    slug: "resume-checker", title: "AI Resume Checker", category: "ai", icon: FileCheck2, accept: DOC_TEXT, multiple: false,
    endpoint: "/api/ai/resume-check", actionLabel: "Check my resume", resultType: "text",
    description: "Get a score and the changes that matter most, matched to a job.",
    longDescription: "AI Resume Checker reads your resume like a recruiter. Paste a job description to see which of its keywords you already cover, and get better wording for weak lines.",
    options: [{ type: "textarea", name: "job", label: "Job description (optional)", placeholder: "Paste the job advert here to check how well you match it" }],
    seo: {
      title: "AI Resume Checker — Free Resume Score & Fixes",
      description: "Check your resume with AI for free. See a score, missing keywords for a job, and better wording for weak lines.",
      keywords: ["resume checker", "ats resume score", "resume review ai", "cv checker free"],
    },
    faqs: [
      { question: "Is this the score a company will give me?", answer: "No. Every company's software works differently. Use the score to compare versions of your own resume, and the suggestions to improve it." },
      AI_NOTE,
    ],
  },

  /* ── Utilities ───────────────────────────────────────────── */
  {
    slug: "word-counter", title: "Word Counter", category: "utility", icon: FileText, ...inPage, workspace: "word-counter",
    description: "Count words, characters, sentences and reading time as you type.",
    longDescription: "Paste or type your text to see words, characters, sentences and reading time straight away. It also changes capitals and removes extra spaces, and it counts Hindi, Bengali and other languages correctly.",
    seo: {
      title: "Word Counter — Count Words & Characters Free",
      description: "Free word and character counter with reading time, sentence count and keyword list. Works in any language, in your browser.",
      keywords: ["word counter", "character count", "count words online", "letter counter"],
    },
  },
  {
    slug: "password-generator", title: "Password Generator", category: "utility", icon: KeyRound, ...inPage, workspace: "password-generator",
    description: "Make strong passwords that nobody can guess.",
    longDescription: "Create strong random passwords, ones that are easy to type, or number PINs. They are made on your device and never sent or saved.",
    seo: {
      title: "Strong Password Generator — Free & Private",
      description: "Generate strong, random passwords for free. Choose the length and characters, or get one that's easy to type. Made on your device.",
      keywords: ["password generator", "strong password", "random password generator", "secure password"],
    },
  },
  {
    slug: "unit-converter", title: "Unit Converter", category: "utility", icon: Ruler, ...inPage, workspace: "unit-converter",
    description: "Convert length, weight, area, temperature, lakh and crore, and more.",
    longDescription: "Convert between metric, imperial and Indian units, including gaj, tola, quintal, lakh and crore. Type a number and see every unit at once.",
    seo: {
      title: "Unit Converter — Length, Weight, Area, Lakh & Crore",
      description: "Free unit converter for length, weight, area, volume, temperature, speed, data and Indian units such as gaj, tola, lakh and crore.",
      keywords: ["unit converter", "cm to inch", "kg to pounds", "sq ft to gaj", "lakh to million"],
    },
  },
  {
    slug: "csv-to-json", title: "CSV to JSON", category: "utility", icon: Braces, accept: ["text/csv"], multiple: false,
    endpoint: "/api/data/convert", actionLabel: "Convert to JSON", resultType: "file", options: [fixed("target", "json")],
    description: "Turn a spreadsheet export into JSON records.",
    longDescription: "CSV to JSON uses the first row as field names and turns every other row into a record. Codes such as 007 keep their zeros.",
    seo: {
      title: "CSV to JSON Converter Online Free",
      description: "Convert CSV to JSON online for free. Handles quotes, semicolons and every language. Runs in your browser.",
      keywords: ["csv to json", "convert csv to json", "csv json converter"],
    },
  },
  {
    slug: "json-to-csv", title: "JSON to CSV", category: "utility", icon: FileSpreadsheet, accept: ["application/json"], multiple: false,
    endpoint: "/api/data/convert", actionLabel: "Convert to CSV", resultType: "file", options: [fixed("target", "csv")],
    description: "Open JSON data in Excel or Google Sheets.",
    longDescription: "JSON to CSV turns a list of records into rows. Nested fields become columns such as address.city, so nothing is lost.",
    seo: {
      title: "JSON to CSV Converter Online Free",
      description: "Convert JSON to CSV online for free. Flattens nested data and opens cleanly in Excel. Runs in your browser.",
      keywords: ["json to csv", "convert json to csv", "json to spreadsheet"],
    },
  },
  {
    slug: "csv-to-excel", title: "CSV to Excel", category: "utility", icon: FileSpreadsheet, accept: ["text/csv"], multiple: false,
    endpoint: "/api/data/convert", actionLabel: "Convert to Excel", resultType: "file", options: [fixed("target", "xlsx")],
    description: "Get a clean .xlsx without lost zeros or broken letters.",
    longDescription: "Opening a CSV directly in Excel can drop leading zeros and garble Hindi or accents. This tool makes a proper Excel file with codes, numbers and languages intact.",
    seo: {
      title: "CSV to Excel Converter Online Free (XLSX)",
      description: "Convert CSV to a real Excel file (XLSX) online for free. Keeps leading zeros, long IDs, Hindi and every other language correct.",
      keywords: ["csv to excel", "csv to xlsx", "convert csv to excel online"],
    },
  },
  {
    slug: "excel-to-csv", title: "Excel to CSV", category: "utility", icon: FileSearch, accept: XLSX, multiple: false,
    endpoint: "/api/data/convert", actionLabel: "Convert to CSV", resultType: "file", options: [fixed("target", "csv")],
    description: "Save the first sheet of a workbook as CSV.",
    longDescription: "Excel to CSV exports the first sheet with the values you see, including the results of formulas. Dates use the year-month-day format every program understands.",
    seo: {
      title: "Excel to CSV Converter Online Free",
      description: "Convert an Excel sheet (XLSX) to CSV online for free. Keeps formula results, dates and every language correct.",
      keywords: ["excel to csv", "xlsx to csv", "convert excel to csv online"],
    },
  },
  {
    slug: "excel-to-json", title: "Excel to JSON", category: "utility", icon: Braces, accept: XLSX, multiple: false,
    endpoint: "/api/data/convert", actionLabel: "Convert to JSON", resultType: "file", options: [fixed("target", "json")],
    description: "Turn a worksheet into JSON records for apps and websites.",
    longDescription: "Excel to JSON reads the first sheet, uses the top row as field names and gives you a clean list of records.",
    seo: {
      title: "Excel to JSON Converter Online Free",
      description: "Convert an Excel sheet (XLSX) to JSON online for free. The first row becomes the field names, and every row becomes a record.",
      keywords: ["excel to json", "xlsx to json", "spreadsheet to json"],
    },
  },
  {
    slug: "json-to-excel", title: "JSON to Excel", category: "utility", icon: FileSpreadsheet, accept: ["application/json"], multiple: false,
    endpoint: "/api/data/convert", actionLabel: "Convert to Excel", resultType: "file", options: [fixed("target", "xlsx")],
    description: "Turn JSON data into a ready-to-use Excel workbook.",
    longDescription: "JSON to Excel turns your records into rows and nested fields into columns, with the header row frozen so it stays in view.",
    seo: {
      title: "JSON to Excel Converter Online Free (XLSX)",
      description: "Convert JSON to an Excel workbook online for free. Nested data becomes columns, and the header row stays in view.",
      keywords: ["json to excel", "json to xlsx", "convert json to excel online"],
    },
  },
];
