import type { ToolCategory } from "./types";

interface CategoryPage {
  /** Page heading. */
  h1: string;
  title: string;
  description: string;
  intro: string;
  /** Common jobs and the tool for each: [what someone wants to do, tool slug]. */
  jobs: [string, string][];
  faqs: { question: string; answer: string }[];
}

/** Text for /tools/<category>. Fonts has one tool, so it has no page of its own. */
export const CATEGORY_PAGES: Partial<Record<ToolCategory, CategoryPage>> = {
  pdf: {
    h1: "Free online PDF tools",
    title: "Free PDF Tools: Edit, Merge, Compress, Sign",
    description: "Edit, sign, merge, split, compress, convert and protect PDFs online for free. Most tools work in your browser, so the file stays on your device.",
    intro: "Everything you need for a PDF, on a phone or a computer. Editing, signing, page changes and form filling happen in your browser, so those documents are never uploaded.",
    jobs: [
      ["Make a PDF small enough for a form", "compress-pdf-to-100kb"],
      ["Join several PDFs into one", "merge-pdf"],
      ["Sign without printing", "sign-pdf"],
      ["Change or add text", "edit-pdf"],
      ["Hide private details for good", "redact-pdf"],
      ["Turn photos into a PDF", "jpg-to-pdf"],
    ],
    faqs: [
      { question: "Which PDF tools keep my file on my device?", answer: "Edit, sign, organize, delete pages, extract pages, crop, fill and compare always run in your browser. Merge, split, rotate, page numbers, PDF to JPG and JPG to PDF do too, unless your browser can't open the file. Compress, protect, unlock, watermark and redact use our server." },
      { question: "Do these tools add a watermark?", answer: "No. A mark appears only if you add one yourself with Watermark PDF." },
    ],
  },
  document: {
    h1: "Convert PDF, Word, Excel and PowerPoint",
    title: "Convert PDF to Word, Excel, PowerPoint and Back",
    description: "Free online converters for office files: PDF to Word, Excel and PowerPoint, and Word, Excel and PowerPoint to PDF. No software and no watermark.",
    intro: "Turn a PDF into a file you can edit, or an Office file into a PDF that looks the same for everyone. You don't need Microsoft Office on your device.",
    jobs: [
      ["Edit a PDF in Word", "pdf-to-word"],
      ["Get a table out of a PDF", "pdf-to-excel"],
      ["Send a resume or letter as PDF", "word-to-pdf"],
      ["Reuse a PDF as slides", "pdf-to-ppt"],
    ],
    faqs: [
      { question: "Why do converted files sometimes look a little different?", answer: "A PDF stores where each letter sits, while Word stores paragraphs and tables. The converter has to work out the structure, so complex pages may need small corrections." },
      { question: "Can I convert a scanned document?", answer: "Make it searchable with OCR PDF first. Without that step a scan is only a picture, and there is no text to convert." },
    ],
  },
  image: {
    h1: "Free online image tools",
    title: "Free Image Tools: Convert, Compress, Resize, Crop",
    description: "Convert, compress, resize and crop images online for free. HEIC to JPG, exact size in KB, passport photos, collages and watermarks, mostly on your device.",
    intro: "Prepare photos for forms, websites and printing. Most of these tools work on your own device, which is faster and keeps your photos private.",
    jobs: [
      ["Get a photo under 20, 50 or 100 KB", "compress-image-to-kb"],
      ["Open iPhone HEIC photos", "heic-to-jpg"],
      ["Make passport photos to print", "passport-photo-maker"],
      ["Change the width and height", "resize-image"],
      ["Remove the location from a photo", "remove-image-metadata"],
      ["Put several photos in one picture", "photo-collage"],
    ],
    faqs: [
      { question: "What is the difference between resizing and compressing?", answer: "Resizing changes the width and height in pixels. Compressing keeps the dimensions and makes the file smaller in KB or MB. Many forms ask for both." },
      { question: "Are my photos uploaded?", answer: "Usually not. JPG, PNG and WebP photos are handled in your browser. Formats it can't open, such as TIFF, or HEIC outside Safari, go to our server and are deleted automatically." },
    ],
  },
  ocr: {
    h1: "Turn pictures and scans into text",
    title: "Free OCR Tools: Image and Scanned PDF to Text",
    description: "Copy text from photos, screenshots and scanned PDFs online for free. Reads English, Hindi, Bengali, Tamil, Telugu and nine more languages.",
    intro: "Text recognition (OCR) reads the letters in a picture so you can copy, search and edit them. Choose the language of the page first, because it makes the biggest difference.",
    jobs: [
      ["Copy text from a photo or screenshot", "image-to-text"],
      ["Get the words out of a PDF", "pdf-to-text"],
      ["Make a scan searchable but keep its look", "ocr-pdf"],
      ["Read handwriting", "handwriting-to-text"],
    ],
    faqs: [
      { question: "Which languages can be read?", answer: "English, Hindi, Bengali, Marathi, Tamil, Telugu, Gujarati, Kannada, Malayalam, Punjabi, Urdu, Spanish, French and German." },
      { question: "What makes a scan easy to read?", answer: "Take it straight from above in even light, with dark text on light paper. About 300 DPI is ideal. Blur and shadows cause most mistakes." },
    ],
  },
  archive: {
    h1: "Open and convert ZIP, RAR and 7z files",
    title: "Open ZIP, RAR and 7z Files Online, Free",
    description: "Open RAR, 7z, ZIP and TAR archives online for free, or convert between ZIP, TAR and TAR.GZ. Nothing to install, on a phone or a computer.",
    intro: "Phones and computers open ZIP files by themselves, but RAR, 7z and TAR often need an extra program. These tools open or convert them on our server, so there is nothing to install, and the files are deleted automatically afterwards.",
    jobs: [
      ["Open a RAR or 7z file", "zip-extractor"],
      ["Change an archive to ZIP", "archive-converter"],
      ["Make a TAR file for Linux", "zip-to-tar"],
    ],
    faqs: [{ question: "Can it open an archive with a password?", answer: "No. Open it with the password on your own computer first." }],
  },
  audio: {
    h1: "Free online audio tools",
    title: "Free Audio Tools: Convert, Cut, Join, Clean Up",
    description: "Convert to MP3, cut ringtones, join recordings and remove background noise online for free. Works with MP3, WAV, M4A, FLAC, OGG and AAC.",
    intro: "Change the format of a recording, keep only the part you need, or make a noisy voice clearer. The files are processed on our server and then deleted automatically.",
    jobs: [
      ["Take the sound out of a video", "mp4-to-mp3"],
      ["Convert iPhone voice memos", "m4a-to-mp3"],
      ["Convert WhatsApp voice notes", "ogg-to-mp3"],
      ["Cut a ringtone", "trim-audio"],
      ["Reduce hum and hiss", "remove-background-noise"],
      ["Get the words as text", "audio-to-text"],
    ],
    faqs: [{ question: "Which audio format plays everywhere?", answer: "MP3. It works on every phone, computer, car stereo and website. Use WAV only when you need to edit the sound." }],
  },
  video: {
    h1: "Free online video tools",
    title: "Free Video Tools: Compress, Convert, Trim, Merge",
    description: "Compress video for WhatsApp, convert MOV and MKV to MP4, trim, join, mute and add subtitles online for free, with no watermark.",
    intro: "Quick fixes for a clip without installing an editor. Videos are processed on our server and then deleted automatically.",
    jobs: [
      ["Make a video small enough to send", "compress-video"],
      ["Play an iPhone video on Windows", "mov-to-mp4"],
      ["Keep only the best part", "trim-video"],
      ["Join several clips", "merge-videos"],
      ["Show subtitles on the video", "add-subtitles-to-video"],
      ["Make a GIF", "video-to-gif"],
    ],
    faqs: [{ question: "How long does a video take?", answer: "It depends on length and resolution. Muting takes seconds, because the picture isn't changed. Compressing or converting a long HD video can take several minutes." }],
  },
  ai: {
    h1: "AI tools for documents, photos and recordings",
    title: "Free AI Tools for PDFs, Photos and Recordings",
    description: "Chat with a PDF, make notes and quizzes, translate documents, transcribe recordings, remove backgrounds and check your resume with AI, free online.",
    intro: "Let AI do the slow parts: reading long documents, typing out recordings and cutting out backgrounds. AI makes mistakes, so check anything important against the original.",
    jobs: [
      ["Ask questions about a document", "chat-with-pdf"],
      ["Make study notes from a chapter", "pdf-to-notes"],
      ["Test yourself before an exam", "pdf-to-quiz"],
      ["Type out a lecture or interview", "audio-to-text"],
      ["Cut out the background of a photo", "background-remover"],
      ["See how your resume fits a job", "resume-checker"],
    ],
    faqs: [
      { question: "Is my document sent to an AI company?", answer: "For some tools, yes. Chat, notes, quizzes, handwriting, captions and the resume checker send the text or picture to Google's Gemini to get an answer. Translation uses Google and text to speech uses Microsoft. Background removal, transcription and subtitles run on our own server. The privacy policy has the details." },
    ],
  },
  generator: {
    h1: "QR code and barcode generators",
    title: "Free QR Code and Barcode Generators",
    description: "Make QR codes for links, Wi-Fi, UPI payments and contacts, and barcodes for products, online for free. Download as PNG or SVG, or many at once.",
    intro: "Create codes that scan properly and print cleanly. They're made in your browser, and QR codes made here never expire, because the information is inside the code itself.",
    jobs: [
      ["Make a QR code for a link, Wi-Fi or UPI", "qr-code-generator"],
      ["Make a barcode for a product", "barcode-generator"],
    ],
    faqs: [
      { question: "What is the difference between a QR code and a barcode?", answer: "A barcode holds a short number or code that a shop scanner looks up. A QR code can hold a whole link, contact or payment request, and any phone camera can read it." },
    ],
  },
  india: {
    h1: "Tools for forms and paperwork in India",
    title: "Exam Photo, GST Invoice, Rent Receipt and ID Tools",
    description: "Free tools for India: exam photo and signature resizer, Aadhaar on one A4 page, GST invoices, HRA rent receipts and resumes. Made on your device.",
    intro: "Photos and signatures in the sizes exam forms ask for, both sides of an ID card on one page, and ready-made business papers. All of them run in your browser, so your documents and details stay on your device.",
    jobs: [
      ["Resize a photo for UPSC, NEET, JEE or IBPS", "exam-photo-resizer"],
      ["Prepare a signature for a form", "signature-resizer"],
      ["Print Aadhaar or PAN on one A4 page", "id-card-to-a4"],
      ["Bill a customer with GST", "gst-invoice-maker"],
      ["Claim HRA with rent receipts", "rent-receipt-maker"],
      ["Write a first resume", "resume-builder"],
    ],
    faqs: [
      { question: "Are these official government tools?", answer: "No. All in one converter is an independent website and isn't connected to any exam body or government office. Always compare the sizes and rules with the official notice." },
      { question: "Is my Aadhaar or photo uploaded?", answer: "No. These tools work in your browser, and the pictures and details never leave your device." },
    ],
  },
  utility: {
    h1: "Quick everyday utilities",
    title: "Word Counter, Passwords, Units, CSV and Excel Tools",
    description: "Count words, make strong passwords, convert units, lakh and crore, and turn CSV, JSON and Excel into each other online for free.",
    intro: "Small jobs done in seconds. The word counter, password generator and unit converter don't need an account, and nothing you type is sent to us.",
    jobs: [
      ["Count words and reading time", "word-counter"],
      ["Make a strong password", "password-generator"],
      ["Convert units, lakh and crore", "unit-converter"],
      ["Open a CSV in Excel without losing zeros", "csv-to-excel"],
      ["Turn a spreadsheet into JSON", "excel-to-json"],
    ],
    faqs: [{ question: "Are the passwords saved anywhere?", answer: "No. They're created on your device and are gone when you close the page, so save the one you choose." }],
  },
};
