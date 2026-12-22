import type { FaqItem } from "./types";

/**
 * Questions people type about each tool, answered in the first sentence so
 * search engines and AI assistants can quote them. Keep them true to what the
 * tool does: check the code before changing a number. Tools that carry their own
 * `faqs` in the registry aren't listed here.
 */
const qa = (...pairs: [question: string, answer: string][]): FaqItem[] => pairs.map(([question, answer]) => ({ question, answer }));

export const TOOL_FAQS: Record<string, FaqItem[]> = {
  /* ── PDF ── */
  "merge-pdf": qa(
    ["How do I combine PDF files into one?", "Add all the PDFs, drag them into the order you want, and press Merge PDFs. You get one file with every page. It works the same way on a phone."],
    ["Can I merge a password-protected PDF?", "Not directly. Remove the password with Unlock PDF first, then merge the copy."],
  ),
  "split-pdf": qa(
    ["How do I save only some pages of a PDF?", "Type the pages you want, such as 1-3, 5, 8-10, and you get one PDF with just those. Leave the box empty to get every page as its own file."],
    ["Does splitting lower the quality?", "No. Pages are copied as they are, so text and pictures stay exactly the same."],
  ),
  "compress-pdf": qa(
    ["How do I make a PDF smaller than a certain size?", "Type the largest size in KB, for example 200, and the tool gets as close as it can while the text stays readable. You can also leave it empty and just choose a level."],
    ["Why did my PDF hardly get smaller?", "It is probably mostly text, which is small already. Compression works on pictures and scans, so a scanned document shrinks far more than one saved from Word."],
  ),
  "rotate-pdf": qa(
    ["How do I turn a PDF the right way up for good?", "Choose 90°, 180° or 270° and download the new file. The turn is saved in the PDF, so it opens the right way up everywhere."],
    ["Can I rotate only one page?", "This tool turns every page. To turn single pages, use Organize PDF."],
  ),
  "protect-pdf": qa(
    ["How do I put a password on a PDF?", "Add the PDF, type a password and download the protected copy. It is encrypted with AES-256, and nobody can open it without the password."],
    ["What if I forget the password?", "It can't be recovered, by us or anyone else. Keep the original file or save the password somewhere safe."],
  ),
  "unlock-pdf": qa(
    ["How do I remove the password from a PDF?", "Add the file, type its current password, and download a copy that opens without one."],
    ["Can you open a PDF if I don't know the password?", "No. This tool needs the correct password. It doesn't guess or break passwords."],
  ),
  "add-page-numbers": qa(
    ["Where can the page numbers go?", "At the bottom in the centre, left or right, or at the top in the centre or right."],
    ["Can numbering start from a number other than 1?", "Yes. Type the first number in “Start at”, for example 5 if this PDF continues an earlier document."],
  ),
  "watermark-pdf": qa(
    ["How do I add a watermark to a PDF?", "Type your text, such as DRAFT or your company name, choose how strong it should be, and download. It is placed on every page."],
    ["How strong should a watermark be?", "Around 30% is easy to see without hiding the text below it. Use more for something that must not be reused."],
  ),
  "organize-pdf": qa(
    ["How do I change the order of pages in a PDF?", "Open the PDF, drag the page pictures into the order you want, and save. You can also turn or delete pages and add pages from another PDF in the same place."],
  ),
  "delete-pdf-pages": qa(
    ["How do I delete a page from a PDF?", "Open the PDF, tap the pages you don't want or type their numbers, and save. You get a new file and the original stays as it was."],
  ),
  "extract-pdf-pages": qa(
    ["What is the difference between extracting and splitting?", "Extracting takes the pages you pick from thumbnails and saves them as one PDF or as separate files. Split PDF is quicker when you already know the page numbers."],
  ),
  "compare-pdf": qa(
    ["How do I see what changed between two PDFs?", "Add the older file, then the newer one. Added words turn green and removed words turn red. The picture view also shows changes in layout, stamps and signatures."],
    ["Can it compare scanned PDFs?", "The picture view works for scans. To compare the words, make both files searchable with OCR PDF first."],
  ),
  "pdf-to-jpg": qa(
    ["Which quality should I choose?", "150 DPI is right for sharing and reading on a screen. Choose 300 DPI for printing, or 96 DPI for the smallest files."],
    ["Can I convert only one page?", "Yes. Type the page numbers you need, such as 2 or 1-3. Every page becomes its own JPG."],
  ),
  "pdf-to-png": qa(
    ["Should I use PNG or JPG for PDF pages?", "Use PNG for diagrams, screenshots and small text, because it has no compression marks. Use JPG for photos and when the file must be small."],
  ),
  "jpg-to-pdf": qa(
    ["How do I turn several photos into one PDF?", "Add all the photos, drag them into order, choose A4 or keep the picture size, and press convert. You get a single PDF with one photo on each page."],
    ["Can I use iPhone HEIC photos?", "Yes. If your browser can't open HEIC, the photos are converted on our server and deleted automatically afterwards."],
  ),
  "png-to-pdf": qa(["What happens to a see-through background?", "It becomes white in the PDF, so logos and screenshots print the way they look on a page."]),

  /* ── Office ── */
  "pdf-to-word": qa(
    ["Will the Word file look like the PDF?", "Simple documents come out very close. Pages with several columns, unusual fonts or complex tables may need small fixes in Word."],
    ["Can I convert a scanned PDF to Word?", "Not directly, because a scan is a picture. Run it through OCR PDF first, or use PDF to Text to copy the words."],
  ),
  "word-to-pdf": qa(
    ["Which Word files can I convert?", "Both .docx and the older .doc format."],
    ["Will my fonts stay the same?", "Common fonts do. If a document uses a rare or paid font, a similar one is used, which can move a line slightly. Check the PDF before you send it."],
  ),
  "pdf-to-excel": qa(
    ["How are the tables arranged in Excel?", "Each table gets its own sheet, named by page and table number. If no table is found, the text is saved line by line in one sheet."],
    ["Does it work with scanned tables?", "No, it needs a PDF with real text. A scan or photo of a table is only a picture."],
  ),
  "excel-to-pdf": qa(["Why does my wide sheet split across pages?", "The PDF follows the page setup in your file. In Excel, set the page to Landscape and “Fit to 1 page wide”, save, and convert again."]),
  "ppt-to-pdf": qa(["What happens to animations and videos?", "Each slide becomes one still page, so animations, transitions and videos aren't included."]),

  /* ── Images ── */
  "jpg-to-png": qa(["Does converting JPG to PNG improve the quality?", "No. It stops further loss when you edit and save again, but detail that JPG already removed doesn't come back. The PNG is usually a larger file."]),
  "png-to-jpg": qa(["What happens to transparent areas?", "They become white, because JPG can't store transparency. If you need it, keep PNG or use WebP."]),
  "webp-converter": qa(["What is a WebP file?", "WebP is an image format made for websites. It is usually smaller than JPG or PNG at the same quality, and every modern browser can show it. Some older programs still can't."]),
  "resize-image": qa(
    ["How do I resize a photo without stretching it?", "Leave “Maintain aspect ratio” on. The photo is made as large as possible inside the width and height you typed, without changing its shape."],
    ["How do I set a size in KB instead of pixels?", "Use Compress Image to an Exact Size. This tool changes the width and height."],
  ),
  "compress-image": qa(
    ["Which quality setting is best?", "80% is a good start: the file is much smaller and the difference is hard to see. Go to 60% when size matters more."],
    ["Are the width and height changed?", "No, only the file size. To change the dimensions, use Resize Image."],
  ),
  "image-converter": qa(["Which image format should I choose?", "JPG for photos, PNG for logos, screenshots and transparency, and WebP for websites. Choose TIFF or BMP only when a program asks for it."]),
  "webp-to-png": qa(["Why won't my program open a WebP picture?", "Older programs were made before WebP was common. A PNG copy opens almost everywhere and keeps any transparent areas."]),
  "webp-to-jpg": qa(["Why do pictures from websites save as WebP?", "Many sites send WebP because it loads faster. Convert it to JPG when a form, printer or older program won't accept it."]),
  "png-to-webp": qa(["Does WebP keep transparency?", "Yes. Transparent areas stay transparent, and the file is usually much smaller than the PNG."]),
  "jpg-to-webp": qa(["Is WebP better than JPG for a website?", "Usually yes. Photos look about the same in a smaller file, so pages load faster. Keep the JPG as your original."]),
  "gif-to-png": qa(["Can I convert an animated GIF?", "You get a still picture of the first frame, because a PNG doesn't move."]),
  "bmp-to-png": qa(["Is any quality lost from BMP to PNG?", "No. PNG packs the same picture without losing anything, and the file is usually much smaller."]),
  "tiff-to-png": qa(["Why can't I see a TIFF in my browser?", "Most browsers don't support TIFF, which is made for scanners and printing. A PNG copy opens in any browser or app."]),
  "heic-to-jpg": qa(
    ["What is a HEIC file?", "It is the format iPhones use to save photos in less space. Many websites, forms and Windows PCs can't open it, so a JPG copy is easier to share."],
    ["How do I make my iPhone take JPG photos?", "Open Settings, then Camera, then Formats, and choose Most Compatible. New photos are then saved as JPG."],
  ),
  "crop-image": qa(["Can I crop to an exact shape or size?", "Yes. Pick a ready-made shape such as square, 16:9 or an Instagram post, or type the width and height in pixels."]),
  "compress-image-to-kb": qa(
    ["How do I reduce a photo to an exact size in KB?", "Type the largest size the form accepts and press the button. You get the clearest JPG that fits. Quality is lowered first, and the dimensions only when that isn't enough."],
    ["The form also has a minimum size. What do I do?", "Use the Exam Photo Resizer, which keeps the file between a lower and an upper limit."],
  ),
  "compress-image-to-20kb": qa(["Will a 20 KB photo look clear?", "A signature or a small face photo will. A full phone photo won't, because there isn't enough room for the detail. Crop it first."]),
  "compress-image-to-50kb": qa(["What is a 50 KB photo used for?", "Many bank, exam and job forms accept a passport-style photo up to 50 KB. Check your form, because some also ask for exact pixels."]),
  "compress-image-to-100kb": qa(["Is 100 KB enough for a document photo?", "Yes, for one page with normal-sized text. Crop out the table around the paper first, so the space is used for the words."]),
  "svg-to-png": qa(["Which width should I choose?", "Use the size where the picture will be shown, or double for sharp phone screens. An SVG has no fixed size, so a large PNG stays just as crisp."]),
  "watermark-image": qa(["Where should I put the watermark?", "A corner looks tidy but is easy to crop off. Text all over the photo is harder to remove, which suits previews you send to clients."]),
  "photo-collage": qa(["How many photos can I use?", "Between 2 and 9 in one collage."]),

  /* ── Text recognition ── */
  "image-to-text": qa(
    ["Which languages can it read?", "English, Hindi, Bengali, Marathi, Tamil, Telugu, Gujarati, Kannada, Malayalam, Punjabi, Urdu, Spanish, French and German. Choose the language first, as it makes a big difference."],
    ["How do I get better results?", "Take the photo straight from above in good light, and crop to the text. For handwriting, use Handwriting to Text instead."],
  ),
  "pdf-to-text": qa(["Does it work with scanned PDFs?", "Yes. Pages with real text are copied directly, and scanned pages are read with text recognition (OCR) in the language you choose."]),
  "ocr-pdf": qa(
    ["How do I know if my PDF is already searchable?", "Try to select a word in it. If you can, the text is already there. If the whole page is selected like a picture, use this tool."],
    ["Will the pages look different?", "No. The text is added as an invisible layer over the scan, so the document looks the same."],
  ),

  /* ── Archives and fonts ── */
  "zip-extractor": qa(["How do I open a RAR or 7z file without installing anything?", "Upload it here and download the contents. If there are many files, you get them in one ordinary ZIP, which phones and computers open by themselves."]),
  "archive-converter": qa(["What is the difference between ZIP and TAR.GZ?", "ZIP opens by itself on Windows, Mac and phones. TAR.GZ is common on Linux and servers, and is often a little smaller."]),
  "zip-to-tar": qa(["Is a TAR file compressed?", "No. TAR only packs files together, so it can be larger than the ZIP. For a smaller file, use Archive Converter and choose TAR.GZ."]),
  "font-converter": qa(["Which font format should I use on a website?", "WOFF2. It is the smallest and works in every modern browser. Keep the TTF or OTF for design programs, and check that the font's licence allows web use."]),

  /* ── Audio ── */
  "audio-converter": qa(["Which audio format should I choose?", "MP3 plays everywhere. Choose WAV for editing, FLAC to keep full quality in less space, and M4A for Apple devices."]),
  "wav-to-mp3": qa(["How much smaller is an MP3 than a WAV?", "Often six to eight times smaller, with a difference most people can't hear. Keep the WAV if you plan to edit it."]),
  "mp3-to-wav": qa(["Does converting MP3 to WAV improve the sound?", "No. The sound stays the same and the file gets much larger. It is useful when an editor or machine accepts only WAV."]),
  "m4a-to-mp3": qa(["Can I convert iPhone voice memos?", "Yes. Voice memos are M4A files. Share the memo to Files on your iPhone, then choose it here."]),
  "flac-to-mp3": qa(["Is quality lost from FLAC to MP3?", "A little, though most people can't hear it at the high setting used here. Keep your FLAC files as the originals."]),
  "ogg-to-mp3": qa(["How do I convert a WhatsApp voice note to MP3?", "Save or share the voice note to your files, then add it here. WhatsApp uses .opus or .ogg files, and both work. The MP3 plays in cars and on older players too."]),
  "trim-audio": qa(["How do I cut an MP3 for a ringtone?", "Type the second where it should start and the second where it should end, such as 45 and 75, and download the piece."]),
  "merge-audio": qa(["Can I join different kinds of audio files?", "Yes. You can mix MP3, WAV, M4A and others. The result is one MP3, in the order you set."]),

  /* ── Video ── */
  "video-converter": qa(["Which video format works everywhere?", "MP4. It plays on phones, computers, TVs and every social app. Choose WebM only for websites, and GIF only for short clips without sound."]),
  "mov-to-mp4": qa(["Why won't my iPhone video play on Windows?", "iPhones save MOV files, sometimes in a newer format that older PCs can't play. The MP4 made here uses H.264, which plays almost everywhere."]),
  "mkv-to-mp4": qa(["Are the subtitles in an MKV kept?", "Not as separate tracks. If you need them, save the subtitles as an SRT file and use Add Subtitles to Video."]),
  "avi-to-mp4": qa(["Will the MP4 be smaller than the AVI?", "Usually, often by a lot. AVI files use older compression, and MP4 with H.264 needs less space for the same picture."]),
  "webm-to-mp4": qa(["Where do WebM files come from?", "Screen recorders and videos saved from websites are often WebM. Convert them to MP4 for WhatsApp, editing apps and TVs."]),
  "video-to-gif": qa(["How long should a GIF be?", "A few seconds. GIF files get large quickly, so trim the clip first. The GIF is 480 pixels wide at 12 frames a second, and has no sound."]),
  "compress-video": qa(
    ["How do I make a video small enough to send?", "Type the largest size in MB, for example 16, and the quality is worked out from the length of the clip. A shorter clip looks better at the same size, so trim it first."],
    ["Does compressing a video lower the quality?", "A little. Balanced looks almost the same on a phone. Choosing 720p saves the most space with the least visible change."],
  ),
  "trim-video": qa(["Does it cut at the exact second?", "Yes. The clip is saved again from the second you type, so it doesn't start a moment early or late."]),
  "merge-videos": qa(["Can I join clips with different shapes?", "Yes. The first clip sets the frame, and the others are fitted inside it with bars instead of being stretched. Put the clip with the right shape first."]),
  "mute-video": qa(["Can I get the sound back later?", "Not from the muted copy, because the sound is removed completely. Your original file isn't changed, so keep it."]),

  /* ── AI ── */
  "ai-summarize": qa(["How long a document can it summarise?", "Up to your plan's file size limit. For very long documents, split out the chapters you need, because a summary of fewer pages keeps more detail."]),
  "background-remover": qa(
    ["How do I get a white background for a product photo?", "Choose White under Background, and the product is placed on plain white. Choose Transparent for a PNG you can put on any design."],
    ["The hair or edges look rough. What can I do?", "Turn on “Refine edges” and choose Person / portrait for people. A photo with a plain background and good light gives the cleanest result."],
  ),
  "image-upscaler": qa(["Can it make a blurry photo sharp?", "It makes a small picture larger, smoother and crisper. It can't bring back detail that was never there, so a face that is only a few pixels wide won't become clear."]),
  "photo-restore": qa(["Are the colours real when a black and white photo is coloured?", "They are a good guess. The AI has learned that sky is usually blue and grass is green, but it can't know the real colour of a dress or a car."]),
  "image-caption": qa(["What is alt text for?", "Screen readers speak it to people who can't see the picture, and search engines use it to understand the image. Read it before you publish, because AI can get a detail wrong."]),
  "pdf-to-audio": qa(["Can I listen to a PDF in Hindi?", "Yes, for a document written in Hindi. Choose the Hindi voice. The voice should match the language of the text, as this tool doesn't translate."]),
  "audio-to-text": qa(["How accurate is it?", "Clear speech in a quiet room comes out very well. Noise, several people talking at once and strong accents cause mistakes, so check names and numbers."]),
  "video-to-subtitles": qa(["Should I choose SRT or VTT?", "SRT works with YouTube and most video editors. Choose VTT for a video player on your own website."]),
  "document-translator": qa(["Does it keep the layout of my document?", "No. It translates the text and gives you a simple Word or text file to edit. Tables, pictures and the page design aren't carried over."]),

  /* ── Makers and utilities ── */
  "resume-builder": qa(["Can hiring software read this resume?", "Yes. English resumes are saved as real text in a simple order, which applicant tracking systems can read. Avoid putting important details in pictures."]),
  "word-counter": qa(["How is reading time worked out?", "From the number of words and an average reading speed. It is an estimate, so plan a little longer for difficult text or a speech."]),
  "password-generator": qa(["How long should a password be?", "At least 16 characters for important accounts such as email and banking. Use a different one for every account, and keep them in a password manager."]),
  "unit-converter": qa(["How many zeros are in one crore?", "Seven: 1 crore is 1,00,00,000, or 10 million. One lakh is 1,00,000, or 100 thousand."]),
  "csv-to-json": qa(["What does the JSON look like?", "A list with one record per row, using the first row as field names. For example, name,city becomes {\"name\": \"Asha\", \"city\": \"Pune\"}."]),
  "json-to-csv": qa(["What kind of JSON can I convert?", "A list of records works best. Fields inside other fields get their own column, such as address.city."]),
  "csv-to-excel": qa(["Why does Excel remove the zeros at the start?", "When you open a CSV directly, Excel guesses that 00712 is a number. Here such codes are stored as text, so the zeros and long IDs stay complete."]),
  "excel-to-csv": qa(["Which sheet is exported?", "The first one. To export another sheet, move it to the front in Excel and save the file first."]),
  "excel-to-json": qa(["How should my sheet be laid out?", "Put the field names in the first row and one record in each row below. Remove titles or empty rows above the names."]),
  "json-to-excel": qa(["Can I open the result in Google Sheets?", "Yes. It is a normal .xlsx file, so it opens in Excel, Google Sheets and LibreOffice."]),
};
