/**
 * Photo, signature and document sizes. The numbers were checked in December 2026
 * against the sources noted below; exam bodies change them often, so every value
 * can be edited in the tool and each screen says to compare with the notice.
 */

export interface FileRule {
  /** Pixels. */
  w: number;
  h: number;
  /** False when the notice gives only a file size and we suggest the pixels. */
  fixed: boolean;
  minKb: number;
  maxKb: number;
  dpi?: number;
  note?: string;
}

export interface ExamPreset {
  id: string;
  label: string;
  /** Which notice the numbers come from. */
  source: string;
  photo?: FileRule;
  signature?: FileRule;
  /** Shown instead of the photo option when no photo file is uploaded. */
  livePhoto?: string;
  extra?: { id: string; label: string; rule: FileRule }[];
}

const LIVE = "takes your photo live in the form or app, so there is no photo file to prepare.";

export const EXAMS: ExamPreset[] = [
  {
    id: "upsc", label: "UPSC Civil Services", source: "2026 notice",
    photo: { w: 600, h: 600, fixed: false, minKb: 20, maxKb: 200, note: "Plain white background. A live photo is also taken, and it has to look like this one." },
    signature: { w: 500, h: 500, fixed: false, minKb: 20, maxKb: 100, note: "Sign three times, one below the other, in black ink, and photograph all three together. The picture should be 350 to 500 pixels." },
  },
  {
    id: "ssc", label: "SSC (CGL)", source: "CGL 2026 notice",
    livePhoto: `SSC ${LIVE}`,
    signature: { w: 709, h: 236, fixed: false, minKb: 10, maxKb: 20, dpi: 300, note: "About 6.0 cm wide and 2.0 cm high." },
  },
  {
    id: "neet", label: "NEET UG", source: "2026 bulletin",
    photo: { w: 413, h: 531, fixed: false, minKb: 10, maxKb: 200, dpi: 300, note: "White background, face about 80% of the photo, ears visible." },
    signature: { w: 600, h: 200, fixed: false, minKb: 10, maxKb: 100 },
  },
  {
    id: "jee", label: "JEE Main", source: "2027 notice",
    photo: { w: 413, h: 531, fixed: false, minKb: 10, maxKb: 200, dpi: 300, note: "White background, face about 80% of the photo, ears visible, no mask. A live photo is also taken." },
    signature: { w: 600, h: 200, fixed: false, minKb: 10, maxKb: 100 },
  },
  {
    id: "ibps", label: "IBPS PO", source: "CRP PO XVI, 2026",
    photo: { w: 200, h: 230, fixed: true, minKb: 20, maxKb: 50, note: "Light background, preferably white. A live photo is also taken." },
    signature: { w: 140, h: 60, fixed: true, minKb: 10, maxKb: 20, note: "Black ink on white paper, not in capital letters." },
    extra: [
      { id: "thumb", label: "Left thumb impression", rule: { w: 240, h: 240, fixed: true, minKb: 20, maxKb: 50, note: "Black or blue ink on white paper." } },
      { id: "declaration", label: "Handwritten declaration", rule: { w: 800, h: 400, fixed: true, minKb: 50, maxKb: 100, note: "In your own handwriting, in English, not in capital letters." } },
    ],
  },
  {
    id: "rrb", label: "RRB NTPC", source: "2026 notices, as reported by coaching sites",
    livePhoto: `RRB NTPC ${LIVE}`,
    signature: { w: 420, h: 180, fixed: false, minKb: 30, maxKb: 49, dpi: 100, note: "At least 140 × 60 pixels. Black ink on white paper." },
  },
  {
    id: "gate", label: "GATE", source: "GATE 2027 website",
    photo: { w: 413, h: 531, fixed: false, minKb: 5, maxKb: 600, dpi: 300, note: "Between 200 × 260 and 530 × 690 pixels. White background, face 60 to 70% of the photo." },
    signature: { w: 540, h: 170, fixed: false, minKb: 3, maxKb: 300, note: "Between 250 × 80 and 580 × 180 pixels. Black or dark blue ink, no capitals." },
  },
  {
    id: "custom", label: "Another exam or form", source: "your own notice",
    photo: { w: 413, h: 531, fixed: false, minKb: 10, maxKb: 50, dpi: 300 },
    signature: { w: 420, h: 140, fixed: false, minKb: 5, maxKb: 20 },
  },
];

export interface PrintPreset {
  id: string;
  label: string;
  /** Printed size in millimetres. */
  mm: [number, number];
  /** Head height (chin to crown) as a share of the photo height. */
  head: [number, number];
  /** Exact pixels for online upload, if the authority sets them. */
  px?: [number, number];
  note?: string;
}

export const PRINT_PHOTOS: PrintPreset[] = [
  { id: "in-online", label: "India passport, online upload (630 × 810 pixels)", mm: [35, 45], px: [630, 810], head: [0.8, 0.85], note: "Plain white background, face straight to the camera, no glasses glare." },
  { id: "35x45", label: "35 × 45 mm (common in India and Europe)", mm: [35, 45], head: [0.7, 0.8] },
  { id: "us", label: "US passport or visa (2 × 2 inch)", mm: [51, 51], px: [600, 600], head: [0.5, 0.69], note: "White or off-white background. Glasses must be off." },
  { id: "in-visa", label: "India visa or OCI (2 × 2 inch)", mm: [51, 51], px: [600, 600], head: [0.5, 0.69] },
  { id: "uk", label: "UK passport (35 × 45 mm)", mm: [35, 45], head: [0.64, 0.76], note: "Light grey or cream background for printed photos." },
  { id: "schengen", label: "Schengen visa (35 × 45 mm)", mm: [35, 45], head: [0.71, 0.8] },
  { id: "ca", label: "Canada passport (50 × 70 mm)", mm: [50, 70], head: [0.44, 0.52], note: "Canada also asks for the photographer's details on the back." },
  { id: "stamp", label: "Stamp size (20 × 25 mm)", mm: [20, 25], head: [0.65, 0.8] },
];

/** Bank cards, Aadhaar PVC, PAN, licence and voter cards (ISO ID-1). */
export const ID_CARD_MM: [number, number] = [85.6, 54];
