/**
 * How-to guides (/guides and /guides/[slug]). Add an entry here and it appears
 * on the index, on the page of the tools it names, and in the sitemap.
 */
import { getTool } from "./tools-registry";

export interface GuideSection {
  heading: string;
  text?: string;
  list?: string[];
}

export interface Guide {
  slug: string;
  title: string;
  seoTitle: string;
  description: string;
  group: "PDF" | "Photos" | "Exams and ID" | "Video and audio" | "Business and work";
  /** The tool the guide is about. */
  tool: string;
  /** Other tools worth linking. */
  also: string[];
  intro: string;
  steps: { title: string; text: string }[];
  sections: GuideSection[];
  faqs: { question: string; answer: string }[];
}

/** Shown on every guide and used as its modified date. */
export const GUIDES_UPDATED = "2026-12-22";

export const GUIDES: Guide[] = [
  {
    slug: "compress-pdf-to-100kb", title: "How to compress a PDF to 100 KB", group: "PDF", tool: "compress-pdf-to-100kb", also: ["delete-pdf-pages", "split-pdf", "compress-pdf"],
    seoTitle: "How to Compress a PDF to 100 KB (Free, Any Phone or PC)",
    description: "Get a PDF under 100 KB for an application form, step by step, and what to do when a scan refuses to get that small.",
    intro: "Job, exam and government forms often refuse a PDF above 100 KB, while one scanned page can be 2 MB. Almost all of that size is pictures, so that is where the savings are.",
    steps: [
      { title: "Open the tool", text: "Go to Compress PDF to 100 KB and add your file." },
      { title: "Set the limit", text: "100 KB is already filled in. If your form allows 200 KB or 500 KB, type that instead, because a higher limit means a clearer document." },
      { title: "Compress", text: "The tool lowers picture quality in small steps and stops at the first version that fits." },
      { title: "Read it before you upload", text: "Open the result and zoom in on names, dates and stamps. If you can't read them, the office can't either." },
    ],
    sections: [
      { heading: "If the file won't go under 100 KB", list: [
        "Delete pages the form doesn't ask for. Every scanned page needs its own share of the 100 KB, so three pages can use up the limit.",
        "Scan again in black and white or greyscale at 150 DPI. Colour photos of paper carry a lot of shadow and texture that nobody needs.",
        "Crop the desk and fingers out of the picture before you make the PDF.",
        "Use the original file if you have it. A PDF saved from Word is often under 100 KB already, but a printout that was scanned again never is.",
      ] },
      { heading: "How many pages fit in 100 KB?", text: "It depends on what is on them. A text PDF made in Word can hold many pages. For scans, plan on one or two readable pages." },
    ],
    faqs: [
      { question: "Does compressing make the text blurry?", answer: "Typed text in a PDF isn't a picture, so it stays sharp. Scanned pages are pictures and do lose some detail." },
      { question: "Is 100 KB the same as 100,000 bytes?", answer: "Some websites count 1 KB as 1,000 bytes and others as 1,024. If a form still refuses your file, set the limit to 95 KB and try again." },
    ],
  },
  {
    slug: "compress-photo-to-20kb-50kb", title: "How to compress a photo to 20 KB or 50 KB", group: "Exams and ID", tool: "compress-image-to-kb", also: ["compress-image-to-20kb", "compress-image-to-50kb", "exam-photo-resizer", "crop-image"],
    seoTitle: "How to Compress a Photo to 20 KB or 50 KB for Online Forms",
    description: "Make a phone photo small enough for a form without turning it into a blur. Works for JPG, PNG and iPhone photos.",
    intro: "A phone photo is usually 2 to 5 MB, about a hundred times more than a form allows. Cropping first and compressing second gives a much better picture than compressing alone.",
    steps: [
      { title: "Crop first", text: "Cut the photo down to the part the form needs, such as your face and shoulders. Pixels you throw away don't take up any of the 50 KB." },
      { title: "Set the size", text: "Open Compress Image to an Exact Size and type the largest number of KB the form accepts." },
      { title: "Compress and check", text: "You get the clearest version that fits. The dimensions are reduced only when lower quality isn't enough." },
    ],
    sections: [
      { heading: "When the form also has a smallest size", text: "Some forms want a range, such as 20 to 50 KB, and refuse a photo that is too small. The Exam Photo Resizer handles both limits, and sets the pixels at the same time." },
      { heading: "Which limit is for what?", list: ["10 to 20 KB is typical for a signature.", "20 to 50 KB is typical for a passport-style photo.", "100 KB and above is typical for documents and certificates."] },
    ],
    faqs: [
      { question: "Is my photo uploaded?", answer: "Normally not. JPG and PNG files are compressed on your own device. A format your browser can't open, such as an iPhone HEIC photo in Chrome, goes to our server and is deleted automatically." },
      { question: "Can I do several photos at once?", answer: "Yes. Add them together and each one is brought under the limit." },
    ],
  },
  {
    slug: "resize-photo-signature-for-exam-form", title: "How to resize a photo and signature for an exam form", group: "Exams and ID", tool: "exam-photo-resizer", also: ["signature-resizer", "compress-image-to-20kb", "passport-photo-maker"],
    seoTitle: "Resize Photo and Signature for UPSC, NEET, JEE Forms",
    description: "Prepare the photo and signature for UPSC, NEET, JEE Main, IBPS and GATE forms, with the sizes from recent notices.",
    intro: "Exam websites check the file size, and sometimes the exact pixels, and reject anything outside the limits. These steps get both right the first time.",
    steps: [
      { title: "Take a proper photo", text: "Stand in front of a plain white wall, facing a window. Ears visible, no cap, no dark glasses." },
      { title: "Choose your exam", text: "Open the Exam Photo Resizer and pick the exam. The pixels and the KB limits are filled in for you." },
      { title: "Fit your face in the frame", text: "Drag the frame so your head and the top of your shoulders fill it." },
      { title: "Compare with your notice", text: "Exam bodies change these numbers between years. If yours are different, type them in." },
      { title: "Do the signature", text: "Sign on white paper in black ink, photograph it from straight above, and use the Signature Resizer. It turns the paper pure white." },
    ],
    sections: [
      { heading: "Sizes in recent notices", text: "Checked in December 2026. Always confirm with the notice for your own exam.", list: [
        "UPSC Civil Services 2026: photo 20 to 200 KB. Signature 20 to 100 KB, signed three times one below the other.",
        "NEET UG 2026 and JEE Main 2027: photo 10 to 200 KB, signature 10 to 100 KB.",
        "IBPS PO 2026: photo 200 × 230 pixels, 20 to 50 KB. Signature 140 × 60 pixels, 10 to 20 KB.",
        "GATE 2027: photo 5 to 600 KB, signature 3 to 300 KB.",
        "SSC CGL 2026: no photo file, because the photo is taken live. Signature 10 to 20 KB, about 6 × 2 cm.",
      ] },
      { heading: "Why forms get rejected", list: ["The file is too small, not too big. Many forms have a lower limit as well.", "The signature is in capital letters.", "The photo is a screenshot or a photo of a printed photo.", "The file is a PNG that was renamed to .jpg. The resizer always saves a real JPG."] },
    ],
    faqs: [
      { question: "Do I need my name and date on the photo?", answer: "Only if your notice says so. The notices we checked for 2026 and 2027 don't ask for it, but the tool can add a strip if yours does." },
      { question: "Can I use the same photo everywhere?", answer: "Keep one good original and make a new file for each form, because the limits are different." },
    ],
  },
  {
    slug: "aadhaar-front-back-one-page", title: "How to put Aadhaar front and back on one A4 page", group: "Exams and ID", tool: "id-card-to-a4", also: ["redact-pdf", "jpg-to-pdf", "crop-image"],
    seoTitle: "How to Put Aadhaar Front and Back on One A4 Page (Real Size)",
    description: "Print both sides of an Aadhaar, PAN or voter card on one A4 page at the real card size, without uploading it anywhere.",
    intro: "Offices often ask for both sides of a card on one sheet. You can make that page on your phone, and the card never has to leave it.",
    steps: [
      { title: "Photograph both sides", text: "Lay the card on a dark table and hold the phone directly above it, so the edges look straight." },
      { title: "Add front and back", text: "Open ID Card on One A4 Page and add one photo to each box." },
      { title: "Trim to the edges", text: "Drag the frame to the edges of the card. Use Straighten if it is slightly tilted." },
      { title: "Write what the copy is for", text: "Add a line such as “For SIM card only” with the date. It is printed across the card, so the copy is hard to misuse." },
      { title: "Download and print", text: "Print at “Actual size” or 100%. “Fit to page” changes the size of the card." },
    ],
    sections: [
      { heading: "Protect your number", text: "Many places don't need your full Aadhaar number. UIDAI offers a masked Aadhaar that shows only the last four digits. Download it from the official UIDAI website and use that when it is accepted." },
      { heading: "Real size or larger?", text: "The real card size is 85.6 × 54 mm, and that is what most offices expect. If the small print is hard to read, choose 1.5 or 2 times larger." },
    ],
    faqs: [
      { question: "Is my Aadhaar uploaded to your server?", answer: "No. This tool runs only in your browser, and the pictures stay on your device." },
      { question: "Does it work for PAN, voter ID and driving licence?", answer: "Yes, for any card of the usual bank card size." },
    ],
  },
  {
    slug: "passport-photo-at-home", title: "How to make a passport photo at home", group: "Exams and ID", tool: "passport-photo-maker", also: ["crop-image", "background-remover", "exam-photo-resizer"],
    seoTitle: "How to Make a Passport Photo at Home With Your Phone",
    description: "Take, crop and print a passport-size photo with your phone, including the right head size and how to print a sheet of copies.",
    intro: "A phone camera is good enough for a passport photo. The usual reasons for rejection are shadows, a tilted head, or a face that is too small in the frame.",
    steps: [
      { title: "Set up the light", text: "Face a window in daylight and stand half a metre away from a plain, light wall so your shadow doesn't fall on it." },
      { title: "Let someone else take it", text: "They should stand about 1.5 metres away with the camera at your eye level. Selfies make the nose look larger and are often refused." },
      { title: "Choose the size", text: "Open the Passport Photo Maker and pick your country or document." },
      { title: "Match the outline", text: "Move the frame until the top of your head and your chin touch the dashed oval." },
      { title: "Fix the background if needed", text: "Press “Make the background white”. Check your hair and ears afterwards." },
      { title: "Print a sheet", text: "Download the 4 × 6 inch sheet and print it at a photo shop at 100% size, or save one photo for an online form." },
    ],
    sections: [
      { heading: "Common sizes", list: ["Indian passport, online upload: 630 × 810 pixels, white background.", "United States passport and visa: 2 × 2 inches.", "United Kingdom and Schengen countries: 35 × 45 mm.", "Canada passport: 50 × 70 mm."] },
      { heading: "What gets a photo refused", list: ["Glasses with reflections, or any glasses for a US photo.", "A big smile. Keep a neutral face.", "Filters, beauty mode or a retouched face.", "Uneven light with one side of the face dark."] },
    ],
    faqs: [
      { question: "Will my photo definitely be accepted?", answer: "Nobody but the passport office can promise that. The tool sets the size and the frame. Read the current rules on the official website before you submit." },
      { question: "Is my photo uploaded?", answer: "Only if you use the white background button, which sends the cropped photo to our server. Everything else happens on your device." },
    ],
  },
  {
    slug: "pdf-to-jpg", title: "How to turn a PDF into JPG pictures", group: "PDF", tool: "pdf-to-jpg", also: ["pdf-to-png", "extract-pdf-pages", "jpg-to-pdf"],
    seoTitle: "How to Convert PDF to JPG (Free, on Phone or Computer)",
    description: "Save PDF pages as JPG or PNG pictures you can post, message or paste anywhere, and choose the right quality for screens or printing.",
    intro: "Pictures are easier than PDFs when you want to post a page on social media, send it in a chat, or put it into a slide.",
    steps: [
      { title: "Add your PDF", text: "Open PDF to JPG and choose the file." },
      { title: "Choose the quality", text: "150 DPI is right for screens and chats. Choose 300 DPI if you want to print the picture." },
      { title: "Choose pages", text: "Leave the box empty for the whole document, or type something like 1-3, 5." },
      { title: "Download", text: "Save pages one at a time, or all of them in a ZIP file." },
    ],
    sections: [
      { heading: "JPG or PNG?", text: "Use JPG for pages with photos, because the files are smaller. Use PNG for diagrams, screenshots and very small text, because it keeps hard edges clean." },
      { heading: "If the pictures look blurry", text: "WhatsApp and other apps shrink pictures when you send them. Send the file as a document instead, and it arrives exactly as you saved it." },
    ],
    faqs: [
      { question: "Can I convert a PDF with a password?", answer: "Remove the password with Unlock PDF first. You need to know the password." },
      { question: "Can I edit the text in the JPG?", answer: "No, a picture has no editable text. To change words, use PDF to Word or Edit PDF on the original." },
    ],
  },
  {
    slug: "photos-to-pdf-on-phone", title: "How to make one PDF from photos on your phone", group: "PDF", tool: "jpg-to-pdf", also: ["compress-pdf-to-100kb", "organize-pdf", "heic-to-jpg", "ocr-pdf"],
    seoTitle: "How to Convert Photos to PDF on Android and iPhone (Free)",
    description: "Turn photos of documents into one tidy PDF on Android or iPhone without installing an app, with the pages straight and in order.",
    intro: "Sending seven loose photos of a document annoys everyone. One PDF keeps the pages together and in order, and you can make it in your phone's browser.",
    steps: [
      { title: "Take clear photos", text: "Hold the phone flat above the paper, use daylight, and fill the frame with the page." },
      { title: "Add them all together", text: "Open JPG to PDF and select every photo in one go." },
      { title: "Put them in order", text: "Drag the photos into page order." },
      { title: "Pick the page", text: "Choose A4 with a small margin for documents you'll print. “Same as the picture” leaves no white border." },
      { title: "Create and download", text: "Save the PDF to your phone, then share it from there." },
    ],
    sections: [
      { heading: "If the PDF is too large", text: "Ten photos can make a 30 MB file. Run it through Compress PDF, or set an exact limit if a form asks for one." },
      { heading: "If you want to search the text", text: "Photos have no text to search. Searchable PDF (OCR) reads the words and adds them to the file, in English, Hindi, Bengali, Tamil and more." },
    ],
    faqs: [
      { question: "Do iPhone photos work?", answer: "Yes. HEIC photos can be added directly, next to JPG and PNG." },
      { question: "Can I add photos to a PDF I already have?", answer: "Make a PDF from the photos, then join the two files with Merge PDF." },
    ],
  },
  {
    slug: "sign-pdf-online", title: "How to sign a PDF without printing it", group: "PDF", tool: "sign-pdf", also: ["edit-pdf", "fill-pdf-form", "signature-resizer"],
    seoTitle: "How to Sign a PDF Online Free (No Printing or Scanning)",
    description: "Add your signature to a PDF on a phone or computer by drawing it, typing it or using a photo.",
    intro: "Printing, signing and scanning a page makes it harder to read and takes ten minutes. Signing it on screen takes one.",
    steps: [
      { title: "Open the PDF", text: "Go to Sign PDF and choose your document. It stays in your browser." },
      { title: "Make a signature", text: "Draw with your finger or mouse, type your name, or add a photo of your signature on white paper. The paper is removed for you." },
      { title: "Place it", text: "Drag it onto the line and pull a corner to resize it." },
      { title: "Add the date", text: "Many forms want one next to the signature." },
      { title: "Download", text: "Save the signed copy and keep the original too." },
    ],
    sections: [
      { heading: "Is this kind of signature enough?", text: "It places a picture of your signature on the page, which is accepted for many everyday papers. It is not a certificate-based digital signature. Company filings, tenders and some government services ask for a DSC or Aadhaar eSign from a licensed provider. If you aren't sure, ask the person who will receive the document." },
      { heading: "Getting a good-looking signature", list: ["Drawing on a phone turned sideways gives you more room.", "For a photo, use a thick black pen on plain paper and avoid shadows."] },
    ],
    faqs: [
      { question: "Can someone copy my signature from the PDF?", answer: "It is possible to copy a picture out of any PDF. Send signed files only to people you trust, and use Protect PDF to add a password." },
      { question: "Can two people sign the same file?", answer: "Yes. The first person signs and sends the file, and the second opens that copy and adds theirs." },
    ],
  },
  {
    slug: "remove-pages-from-pdf", title: "How to remove pages from a PDF", group: "PDF", tool: "delete-pdf-pages", also: ["extract-pdf-pages", "organize-pdf", "split-pdf"],
    seoTitle: "How to Delete Pages From a PDF for Free",
    description: "Delete blank, extra or private pages from a PDF for free, or keep only the pages you need, without uploading the file.",
    intro: "Extra pages make a file larger, and sometimes show things the reader shouldn't see. Taking them out doesn't affect the quality of the rest.",
    steps: [
      { title: "Open the PDF", text: "Go to Delete PDF Pages. You'll see a small picture of every page." },
      { title: "Tap the pages to delete", text: "For a long document it's quicker to type numbers, such as 2, 5-8." },
      { title: "Save", text: "Download the new file. The original isn't changed." },
    ],
    sections: [
      { heading: "Delete or extract?", text: "Use Delete when you want to drop a few pages. Use Extract PDF Pages when you want to keep only a few, such as pages 3 to 5 of a 200-page report." },
      { heading: "Hiding one detail on a page", text: "You don't have to delete a whole page to hide a phone number. Redact PDF removes just that part." },
    ],
    faqs: [
      { question: "Will page numbers printed on the pages change?", answer: "No. They are part of each page. If you need new ones, add them with Add Page Numbers." },
      { question: "Can I get a deleted page back?", answer: "Not from the new file. Keep your original." },
    ],
  },
  {
    slug: "redact-pdf-safely", title: "How to hide information in a PDF so nobody can recover it", group: "PDF", tool: "redact-pdf", also: ["protect-pdf", "delete-pdf-pages", "edit-pdf"],
    seoTitle: "How to Redact a PDF Properly (So Text Can't Be Recovered)",
    description: "Why a black box isn't enough, and how to remove names, numbers and other private details from a PDF for good.",
    intro: "Drawing a black rectangle over a phone number hides it from your eyes only. The number is still in the file, and anyone can select it and copy it. Redaction deletes the text itself.",
    steps: [
      { title: "Open the PDF", text: "Go to Redact PDF and choose your file." },
      { title: "Mark the private parts", text: "Drag boxes over them, or type a word or number to mark it on every page." },
      { title: "Redact", text: "The marked text and pictures are deleted, and a black box shows where they were." },
      { title: "Test the result", text: "Open the new file, press Ctrl+F and search for the detail you removed. Nothing should be found." },
    ],
    sections: [
      { heading: "Places people forget", list: ["The same name in a page header or footer.", "Account numbers inside a table or a scanned picture. A word search can't find text in a scan, so mark those by hand.", "Signatures, photos and QR codes. An Aadhaar QR code holds personal details.", "The file name."] },
    ],
    faqs: [
      { question: "Is a password enough instead?", answer: "A password decides who can open the file. Everyone who opens it still sees everything. If the reader shouldn't see a detail, redact it." },
      { question: "Can I undo a redaction?", answer: "No, and that is the point. Keep your original file somewhere safe." },
    ],
  },
  {
    slug: "make-scanned-pdf-searchable", title: "How to make a scanned PDF searchable", group: "PDF", tool: "ocr-pdf", also: ["pdf-to-text", "image-to-text", "handwriting-to-text", "pdf-to-word"],
    seoTitle: "How to Make a Scanned PDF Searchable (OCR, Hindi Too)",
    description: "Add searchable, copyable text to scanned documents in English, Hindi, Bengali, Tamil and more.",
    intro: "If you can't select a word in your PDF, the pages are pictures. OCR reads the words in those pictures and adds them behind the page, so search and copy start working.",
    steps: [
      { title: "Add the scan", text: "Open Searchable PDF (OCR) and choose your file." },
      { title: "Pick the language", text: "This matters a lot. Hindi read as English comes out as nonsense. For mixed papers, choose the option with English added." },
      { title: "Start", text: "Long scans can take a few minutes, because every page is read." },
      { title: "Check it", text: "Open the result and search for a word you can see on the page." },
    ],
    sections: [
      { heading: "How to get better results", list: ["Scan at 300 DPI.", "Keep pages straight. A slight tilt lowers accuracy.", "Avoid shadows near the spine of a book by pressing it flat."] },
      { heading: "What OCR can't do", text: "It is made for printed text. For handwritten pages use Handwriting to Text, which uses AI and copes much better." },
    ],
    faqs: [
      { question: "Will the pages look different?", answer: "No. The text is invisible and sits behind the picture you already have." },
      { question: "Can I trust the text for legal papers?", answer: "Use it to search and to save typing. OCR can confuse letters such as 0 and O, so check names, dates and amounts against the page." },
    ],
  },
  {
    slug: "convert-heic-to-jpg", title: "How to open iPhone HEIC photos by converting them to JPG", group: "Photos", tool: "heic-to-jpg", also: ["compress-image", "remove-image-metadata", "jpg-to-pdf"],
    seoTitle: "How to Convert HEIC to JPG (Open iPhone Photos Anywhere)",
    description: "Turn iPhone HEIC photos into JPG files that Windows, Android and every online form can open.",
    intro: "Since iOS 11, iPhones have saved photos as HEIC to save space. Many websites, older computers and online forms can't open them.",
    steps: [
      { title: "Add your photos", text: "Open HEIC to JPG and select as many as you want." },
      { title: "Convert", text: "Each photo keeps its full size." },
      { title: "Download", text: "Save them one by one, or together as a ZIP." },
    ],
    sections: [
      { heading: "Make the iPhone save JPG from now on", text: "Open Settings, then Camera, then Formats, and choose “Most Compatible”. New photos are saved as JPG. They take roughly twice the space." },
      { heading: "Sending photos to a computer", text: "In Settings, under Photos, set “Transfer to Mac or PC” to Automatic. The iPhone then converts photos as it copies them over a cable." },
    ],
    faqs: [
      { question: "Do I lose quality?", answer: "Very little. JPG throws away some detail, but at the setting we use you won't see it at normal size." },
      { question: "Are the photos uploaded?", answer: "In Safari they are converted on your device. Other browsers can't read HEIC, so the photos go to our server and are deleted automatically." },
    ],
  },
  {
    slug: "remove-location-from-photos", title: "How to remove the location from a photo before sharing it", group: "Photos", tool: "remove-image-metadata", also: ["compress-image", "heic-to-jpg", "crop-image"],
    seoTitle: "How to Remove GPS Location and EXIF Data From Photos",
    description: "Photos can carry the exact place they were taken. See what your phone saves in them, and remove it before you share or sell something online.",
    intro: "Phones can write the GPS position, date, and camera model into every photo. If you post a picture taken at home as a file, you may be sharing your address with it.",
    steps: [
      { title: "Add your photos", text: "Open the metadata remover. Your photos stay on your device." },
      { title: "Clean them", text: "Location, camera details, dates and hidden previews are taken out. The picture itself isn't changed." },
      { title: "Share the new copy", text: "Send the cleaned file, not the original." },
    ],
    sections: [
      { heading: "Which apps remove it for you?", text: "Many social networks and chat apps strip location when they shrink a photo. Sending a photo as a document, by email or through cloud storage usually keeps everything. If in doubt, clean it first." },
      { heading: "Stop it at the source", list: ["iPhone: Settings, Privacy & Security, Location Services, Camera, then choose Never.", "Android: open the Camera app's settings and turn off location tags. The wording depends on the brand."] },
    ],
    faqs: [
      { question: "Does removing it lower the quality?", answer: "No. For JPG, PNG and WebP photos only the hidden details are removed, and the picture data stays as it was." },
      { question: "Can people still work out where I was?", answer: "Possibly, from what is visible in the picture, such as a street sign. Crop or blur those parts yourself." },
    ],
  },
  {
    slug: "extract-mp3-from-video", title: "How to get the sound of a video as an MP3", group: "Video and audio", tool: "mp4-to-mp3", also: ["trim-audio", "audio-converter", "remove-background-noise"],
    seoTitle: "How to Convert MP4 to MP3 (Extract Audio From Video)",
    description: "Save a lecture, interview or voice recording from a video file as an MP3 you can listen to anywhere.",
    intro: "An hour of video can be a gigabyte. The sound alone is usually under 100 MB, plays with the screen off, and fits on any phone.",
    steps: [
      { title: "Add the video", text: "Open MP4 to MP3. MOV, WebM, AVI and MKV files work too." },
      { title: "Convert", text: "The picture is dropped and the sound is saved as an MP3." },
      { title: "Trim it if you like", text: "Trim Audio cuts off a long intro, or makes a ringtone." },
    ],
    sections: [
      { heading: "If the voice is hard to hear", text: "Run the file through Remove Background Noise. It lowers steady sounds such as fans and air conditioners." },
      { heading: "Only use recordings you have rights to", text: "Your own videos and recordings you were given permission to use are fine. Taking the sound from someone else's music video usually isn't allowed." },
    ],
    faqs: [
      { question: "Can I paste a YouTube link?", answer: "No. The tool works with files you already have." },
      { question: "Why is there no sound in my MP3?", answer: "The video probably has no sound track. Play it with the volume up to check." },
    ],
  },
  {
    slug: "compress-video-for-whatsapp", title: "How to make a video small enough for WhatsApp", group: "Video and audio", tool: "compress-video", also: ["trim-video", "mute-video", "add-subtitles-to-video"],
    seoTitle: "How to Compress a Video for WhatsApp Without Ruining It",
    description: "Send long or high-quality videos on WhatsApp by choosing the size yourself instead of letting the app squash them.",
    intro: "When you send a video, WhatsApp shrinks it and decides the quality for you. Compressing it yourself first gives you a predictable size and usually a better picture.",
    steps: [
      { title: "Cut it first", text: "Trim Video removes the parts nobody needs. Half the length means half the file." },
      { title: "Set a target", text: "In Compress Video, type a limit in “Or fit within (MB)”. 16 MB works almost everywhere, including older phones." },
      { title: "Lower the resolution for long clips", text: "720p looks fine on a phone screen. For anything over five minutes, try 480p." },
      { title: "Send it", text: "If quality matters most, attach the file as a document. WhatsApp then sends it unchanged." },
    ],
    sections: [
      { heading: "What 16 MB can hold", text: "About one to two minutes at 720p, or four to five minutes at 480p, usually looks fine. Beyond that the picture gets blocky, so split the video or send it as a document." },
    ],
    faqs: [
      { question: "What is the size limit on WhatsApp?", answer: "It has changed over the years and depends on how you send the file. Documents can be up to 2 GB, while videos sent from the gallery are limited to much less and are compressed." },
      { question: "Will the sound stay in sync?", answer: "Yes. Picture and sound are processed together." },
    ],
  },
  {
    slug: "add-subtitles-to-video", title: "How to add subtitles that always show", group: "Video and audio", tool: "add-subtitles-to-video", also: ["video-to-subtitles", "trim-video", "compress-video"],
    seoTitle: "How to Add Subtitles to a Video Permanently (Free)",
    description: "Create a subtitle file with AI, fix mistakes, and burn it into the video so it shows on every phone and app.",
    intro: "Many people watch videos without sound, and social apps ignore separate subtitle files. Burning the words into the picture makes sure everyone sees them.",
    steps: [
      { title: "Get a subtitle file", text: "If you don't have an SRT file, the AI Subtitle Generator listens to your video and writes one." },
      { title: "Fix the mistakes", text: "Open the SRT in Notepad or any text editor. Correct names and technical words, and leave the time lines alone." },
      { title: "Add both files", text: "In Add Subtitles to Video, choose the video and the SRT together." },
      { title: "Choose size and position", text: "Large text suits phones. Use the top if something important is at the bottom of the picture." },
      { title: "Download", text: "Watch the first minute to check that the words match the speech." },
    ],
    sections: [
      { heading: "Writing subtitles people can read", list: ["No more than two lines at a time.", "Around 40 letters on a line.", "Leave each one up for at least a second."] },
    ],
    faqs: [
      { question: "Can I remove burned-in subtitles later?", answer: "No, they become part of the picture. Keep the original video." },
      { question: "Do Hindi and other Indian scripts work?", answer: "Yes. Save the subtitle file as UTF-8, which most editors do by default." },
    ],
  },
  {
    slug: "pdf-to-word-keep-formatting", title: "How to convert a PDF to Word and keep the layout", group: "Business and work", tool: "pdf-to-word", also: ["ocr-pdf", "edit-pdf", "pdf-to-excel"],
    seoTitle: "How to Convert PDF to Word Without Losing Formatting",
    description: "Get an editable Word file from a PDF, and fix the things that usually go wrong: moved text, changed fonts and scanned pages.",
    intro: "A PDF stores where each letter sits on the page. It doesn't know what a paragraph or a table is, so every converter has to work it out. Simple layouts convert very well, and complicated ones need a little cleaning up.",
    steps: [
      { title: "Check that the text can be selected", text: "Open the PDF and try to select a sentence. If you can't, it is a scan. Run Searchable PDF (OCR) first." },
      { title: "Convert", text: "Open PDF to Word, add the file and download the .docx." },
      { title: "Compare the two", text: "Look at tables, headers and page breaks first, since they change most often." },
    ],
    sections: [
      { heading: "Fixing common problems", list: ["Different letters: the PDF uses a font you don't have. Select everything and choose a similar one.", "Lines that break too early: use Find and Replace in Word to remove extra line breaks.", "Shifted tables: for data, PDF to Excel is often the better choice."] },
      { heading: "When you don't need Word at all", text: "To correct a typo, fill in a line or add a note, Edit PDF is faster and nothing in the layout moves." },
    ],
    faqs: [
      { question: "Can I convert it back to PDF?", answer: "Yes. Make your changes and use Word to PDF." },
      { question: "Does it work with a password-protected PDF?", answer: "Unlock it with its password first." },
    ],
  },
  {
    slug: "make-gst-invoice", title: "How to make a GST invoice for free", group: "Business and work", tool: "gst-invoice-maker", also: ["qr-code-generator", "merge-pdf", "compress-pdf"],
    seoTitle: "How to Make a GST Invoice Online (CGST, SGST and IGST)",
    description: "What a GST invoice must contain, when to charge CGST and SGST or IGST, and how to make the PDF in a few minutes.",
    intro: "A GST invoice has a fixed list of things it must show. Miss one and your customer may not be able to claim their input tax credit.",
    steps: [
      { title: "Enter your business once", text: "Name, address and GSTIN. They are remembered in your browser for next time." },
      { title: "Add the customer", text: "With a GSTIN, the state is filled in for you. For a customer without one, an invoice of ₹50,000 or more needs their address and state." },
      { title: "List the items", text: "Quantity, price, GST rate and the HSN or SAC code." },
      { title: "Check the tax", text: "The split is worked out from the two states. Look at the preview before you download." },
      { title: "Add payment details", text: "With your UPI ID, the invoice shows a QR code for the exact amount." },
    ],
    sections: [
      { heading: "CGST and SGST, or IGST?", text: "If you and the place of supply are in the same state, the tax is split in half: 18% becomes 9% CGST and 9% SGST. If the states are different, or it is an export or a supply to an SEZ, the full 18% is IGST. The customer pays the same total either way." },
      { heading: "What every tax invoice needs", list: ["Your name, address and GSTIN.", "A number of up to 16 characters, in one series, that isn't repeated in the same financial year.", "The date, the customer's details, and the place of supply for sales to another state.", "A description, quantity, HSN or SAC code, taxable value, rate and amount of tax.", "Whether tax is payable on reverse charge.", "A signature."] },
      { heading: "If you aren't registered, or use the composition scheme", text: "You can't charge GST. Choose “Invoice” if you aren't registered, or “Bill of supply” under the composition scheme." },
    ],
    faqs: [
      { question: "Is this an e-invoice?", answer: "No. Businesses above the turnover limit must also register each invoice on the government portal and get an IRN. This tool doesn't do that." },
      { question: "Which GST rates apply now?", answer: "Since 22 September 2025 most items are at 0%, 5%, 18% or 40%, with special low rates for things such as gold. Check the rate for your item, or ask your accountant." },
    ],
  },
  {
    slug: "rent-receipts-for-hra", title: "How to make rent receipts for your HRA claim", group: "Business and work", tool: "rent-receipt-maker", also: ["merge-pdf", "compress-pdf", "sign-pdf"],
    seoTitle: "How to Make Rent Receipts for HRA (PAN and Stamp Rules)",
    description: "What a rent receipt must show, when you need the landlord's PAN or a revenue stamp, and how to make a year of receipts at once.",
    intro: "To give you the HRA exemption, your employer asks for proof that you paid rent. That usually means receipts signed by your landlord.",
    steps: [
      { title: "Enter the details once", text: "Your name, the landlord's name, the address and the monthly rent." },
      { title: "Choose the months", text: "One button selects the whole financial year, April to March." },
      { title: "Download and print", text: "You get one PDF with three receipts on each page." },
      { title: "Have them signed", text: "Your landlord signs each receipt after the rent is paid. Then scan them, or hand in the paper." },
    ],
    sections: [
      { heading: "When you need the landlord's PAN", text: "If the rent for the year is more than ₹1,00,000, which is about ₹8,333 a month, your employer needs the landlord's PAN." },
      { heading: "When you need a revenue stamp", text: "Usually when more than ₹5,000 is paid in cash for one receipt. The tool leaves a space for it. Rent paid by bank transfer or UPI normally doesn't need a stamp." },
      { heading: "Keep other proof too", text: "Your employer or the tax department may ask for the rent agreement and bank statements. Paying by transfer makes this easy." },
    ],
    faqs: [
      { question: "Can I pay rent to my parents and claim HRA?", answer: "It can be allowed if they own the home, you really pay them, and they declare the rent as income. Ask a tax adviser about your case." },
      { question: "Can I make receipts for rent I didn't pay?", answer: "No. A false claim can lead to tax, interest and penalties. Use the tool only for rent you paid." },
    ],
  },
  {
    slug: "make-a-resume-for-freshers", title: "How to make a resume with no experience", group: "Business and work", tool: "resume-builder", also: ["resume-checker", "compress-pdf", "word-counter"],
    seoTitle: "How to Make a Resume as a Fresher (Free, ATS-Friendly)",
    description: "What to put on a first resume, how to describe projects, and how to get past the software that reads it first.",
    intro: "With no jobs to list, a resume has to show what you can do in other ways: projects, internships, coursework and results. One page is enough.",
    steps: [
      { title: "Put education first", text: "In the Resume Builder, switch on “Put education before experience”. Add your degree, college, years and marks if they are good." },
      { title: "Describe two or three projects", text: "Say what you made, which tools you used, and what came of it. Numbers help, such as “used by 40 classmates”." },
      { title: "List skills from the job advert", text: "Use the same words the advert uses, but only for things you can really do." },
      { title: "Write the summary last", text: "Two sentences: who you are and what kind of work you want." },
      { title: "Get it checked", text: "Run the PDF through the AI Resume Checker with the job description, then ask a person to read it." },
    ],
    sections: [
      { heading: "Resumes that software can read", list: ["One column, with plain headings such as Education and Projects.", "Real text, not a picture of a resume. The builder's PDF is real text.", "No photos, icons or skill bars."] },
      { heading: "Weak and strong lines", list: ["Weak: “Worked on a website project.” Strong: “Built a website for the college fest that took 300 registrations in a week.”", "Weak: “Good communication skills.” Strong: “Presented our final-year project to a panel of five professors.”"] },
    ],
    faqs: [
      { question: "Should I add my photo, age or father's name?", answer: "Not for most private jobs. Add them only if the employer asks for a biodata." },
      { question: "How long should it be?", answer: "One page for a fresher. Two pages are fine once you have several years of work to show." },
    ],
  },
];

export const GUIDES_BY_SLUG: Record<string, Guide> = Object.fromEntries(GUIDES.map((g) => [g.slug, g]));

/** Guides about a tool. A guide that only mentions it counts when both tools are of
 *  the same kind (so Merge PDF doesn't suggest the GST invoice guide). */
export function guidesForTool(slug: string, limit = 3): Guide[] {
  const kind = getTool(slug)?.category;
  return GUIDES.filter((g) => g.tool === slug || (g.also.includes(slug) && getTool(g.tool)?.category === kind))
    .sort((a, b) => Number(b.tool === slug) - Number(a.tool === slug))
    .slice(0, limit);
}
