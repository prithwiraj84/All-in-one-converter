import { isClientTool } from "./client-tools";
import { formatLabels, joinFormats } from "./file-types";
import { TOOL_FAQS } from "./tool-faqs";
import type { Tool, WorkspaceKind } from "./tools-registry";

/**
 * Where a tool does its work:
 * - browser: always on the visitor's device
 * - first:   on the device when it can open the file, otherwise on the server
 * - mixed:   the screen runs on the device and one step uses the server
 * - server:  uploaded and processed
 */
export type Place = "browser" | "first" | "mixed" | "server";

export function toolPlace(tool: Tool): Place {
  if (tool.workspace) return tool.serverWork ? "mixed" : "browser";
  if (tool.browserOnly) return "browser";
  return isClientTool(tool.slug) ? "first" : "server";
}

export type StepText = { title: string; text: string };

const UPLOAD: Record<"browser" | "first" | "server", StepText[]> = {
  browser: [
    { title: "Choose your file", text: "Drag and drop it or browse. It opens in your browser and isn't uploaded." },
    { title: "Pick your options", text: "The work is done on your own device." },
    { title: "Download the result", text: "Save the new file. There's no watermark." },
  ],
  first: [
    { title: "Choose your file", text: "Drag and drop it or browse from your phone or computer." },
    { title: "Pick your options", text: "Most files are handled right on your device. Our server steps in when your browser can't open one." },
    { title: "Download the result", text: "Save the new file. There's no watermark." },
  ],
  server: [
    { title: "Upload your file", text: "Drag and drop it or browse. It's sent over an encrypted connection." },
    { title: "We process it", text: "Our server does the work, so it doesn't slow down your device." },
    { title: "Download the result", text: "Save the new file. We delete our copy automatically afterwards." },
  ],
};

const GENERATE: StepText[] = [
  { title: "Add your content", text: "Pick a type and fill in the details. The preview updates as you type." },
  { title: "Customize the design", text: "Set colors, size, style and text until it looks exactly right." },
  { title: "Download", text: "Save print-ready PNG or SVG files, or a whole batch as a ZIP." },
];
const PAGES: StepText[] = [
  { title: "Open your PDF", text: "The pages appear in your browser. Nothing is uploaded." },
  { title: "Choose the pages", text: "Tap pages to select them, or type page numbers." },
  { title: "Save the new PDF", text: "Your original file isn't changed." },
];
const PHOTO: StepText[] = [
  { title: "Add your photo", text: "It opens in your browser and isn't uploaded." },
  { title: "Set the frame and size", text: "Drag the frame, and pick a ready-made size or type your own." },
  { title: "Download", text: "Save the finished picture, without a watermark." },
];
const FORM: StepText[] = [
  { title: "Fill in the details", text: "They stay in this browser, ready for next time." },
  { title: "Check the preview", text: "It shows the real PDF and updates as you type." },
  { title: "Download the PDF", text: "Print it or send it. There's no watermark." },
];
const INSTANT = (first: StepText, second: StepText): StepText[] => [first, second, { title: "Copy the result", text: "Nothing you type is sent to us." }];

const BY_SCREEN: Partial<Record<WorkspaceKind, StepText[]>> = {
  qr: GENERATE, barcode: GENERATE,
  "organize-pdf": [PAGES[0], { title: "Move the pages", text: "Drag to reorder, rotate or delete, and add pages from other PDFs." }, PAGES[2]],
  "delete-pdf-pages": PAGES, "extract-pdf-pages": PAGES,
  "crop-pdf": [PAGES[0], { title: "Drag the frame", text: "Use the same crop for every page, or set pages one by one." }, PAGES[2]],
  "fill-pdf-form": [PAGES[0], { title: "Fill in the boxes", text: "Click a highlighted box and type. Tick boxes and lists work too." }, { title: "Save the form", text: "Lock your answers if nobody should change them." }],
  "compare-pdf": [{ title: "Add both versions", text: "Put the older PDF first, then the newer one." }, { title: "See what changed", text: "Added words are green and removed words are red. You can also compare the pages as pictures." }, { title: "Save the report", text: "Download it to share or keep." }],
  "crop-image": PHOTO, "exam-photo": PHOTO, "signature-resizer": [{ title: "Add your signature", text: "Sign on white paper and take a clear photo of it." }, PHOTO[1], { title: "Download", text: "The file is inside the size limits you chose." }],
  "photo-collage": [{ title: "Add your photos", text: "Choose 2 to 9. They open in your browser and aren't uploaded." }, { title: "Pick a layout", text: "Drag inside each photo to show the right part." }, PHOTO[2]],
  "passport-photo": [{ title: "Add a photo", text: "Face the camera in even light." }, { title: "Fit the face to the outline", text: "Choose your country's size. You can also change the background to white." }, { title: "Download or print", text: "Save one photo, or a sheet of copies ready to print." }],
  "id-card": [{ title: "Add both sides", text: "Take straight, well-lit photos. They stay on your device." }, { title: "Trim each side", text: "Drag the frame to the edges of the card." }, { title: "Print or save", text: "Get one A4 page as PDF or JPG, at the card's real size." }],
  "gst-invoice": FORM, "rent-receipt": FORM, "resume-builder": FORM,
  "word-counter": INSTANT({ title: "Paste your text", text: "Or type it straight into the box." }, { title: "Read the counts", text: "They update as you type." }),
  "password-generator": INSTANT({ title: "Pick a kind", text: "Strongest, easy to type, or a number PIN." }, { title: "Set the length", text: "Longer is safer. The bar shows how strong it is." }),
  "unit-converter": INSTANT({ title: "Pick what to convert", text: "Length, weight, land area, lakh and crore, and more." }, { title: "Type a number", text: "See the answer in every unit at once." }),
};

export function toolSteps(tool: Tool): StepText[] {
  if (tool.steps) return tool.steps;
  if (tool.workspace) return BY_SCREEN[tool.workspace] ?? FORM;
  const place = toolPlace(tool);
  return UPLOAD[place === "mixed" ? "server" : place];
}

/** Nothing to download: the result is copied from the page. */
const isCalculator = (tool: Tool) => ["word-counter", "password-generator", "unit-converter"].includes(tool.workspace ?? "");
/** Starts from what the visitor types, not from a file. */
const isTyped = (tool: Tool) => isCalculator(tool) || ["qr", "barcode", "gst-invoice", "rent-receipt", "resume-builder"].includes(tool.workspace ?? "");

/** Four short facts next to the tool. `{free_retention}` comes from the plan settings. */
export function toolHighlights(tool: Tool): string[] {
  const third: Record<Place, string> = {
    browser: isTyped(tool) ? "Private: what you type stays with you" : "Private: your files stay on your device",
    first: "Works on your device whenever it can",
    mixed: "Uploads deleted after {free_retention}",
    server: "Files deleted after {free_retention}",
  };
  const generator = tool.workspace === "qr" || tool.workspace === "barcode";
  return [isCalculator(tool) ? "Free, no account needed" : "Free, with no watermark", third[toolPlace(tool)], generator ? "PNG, SVG & batch ZIP" : "Nothing to install", "Works on any device"];
}

export function toolFaqs(tool: Tool): { question: string; answer: string }[] {
  const place = toolPlace(tool);
  const safe: Record<Place, string> = {
    browser: `Yes. ${isTyped(tool) ? "What you enter never leaves" : "Your files never leave"} your device. The work is done in your browser, and nothing is sent to our servers.`,
    first:
      "Yes. When your browser can open the file, the work is done on your device and nothing is uploaded. Otherwise the file goes to our server over an encrypted connection and is deleted automatically {retention}.",
    mixed: "Yes. Files that need our server are sent over an encrypted connection and deleted automatically {retention}. We never sell your files.",
    server: "Yes. Files are sent over an encrypted connection and deleted automatically {retention}. We never sell your files.",
  };
  return [
    ...(tool.faqs ?? TOOL_FAQS[tool.slug] ?? []),
    {
      question: `Is ${tool.title} free to use?`,
      answer: isCalculator(tool)
        ? `Yes, ${tool.title} is free and you don't need an account.`
        : `Yes, ${tool.title} is free and adds no watermark. You can try it without an account. A free sign-in is needed only to download the result.`,
    },
    { question: isTyped(tool) ? "Is what I enter private?" : "Are my files safe?", answer: safe[place] },
  ];
}

/** One sentence on where a tool works, for llms.txt. */
export const PLACE_LABELS: Record<Place, string> = {
  browser: "Runs in the browser, no upload.",
  first: "Runs in the browser when possible, otherwise on the server.",
  mixed: "Runs in the browser, with one step on the server.",
  server: "Runs on the server.",
};

/** Plain facts for the "At a glance" table. Placeholders come from the plan settings. */
export function toolFacts(tool: Tool): [label: string, value: string][] {
  const place = toolPlace(tool);
  const where: Record<Place, string> = {
    browser: "In your browser. Nothing is uploaded",
    first: "In your browser when it can open the file, otherwise on our server",
    mixed: "In your browser, with one step on our server",
    server: "On our server, over an encrypted connection",
  };
  const facts: [string, string][] = [["Price", isCalculator(tool) ? "Free" : "Free, with no watermark"]];
  if (tool.accept.length) facts.push(["Works with", `${joinFormats(formatLabels(tool.accept)).replace(" or ", " and ")}${tool.multiple ? ", several files at once" : ""}`]);
  if (tool.accept.length && !tool.workspace) facts.push(["Largest file", "{file_limits}"]);
  facts.push(["Where it runs", where[place]]);
  if (place !== "browser") facts.push(["Uploads are deleted", "Automatically {retention}"]);
  facts.push(["Account", isCalculator(tool) ? "Not needed" : "Free sign-in, only to download"]);
  facts.push(["Devices", "Any phone, tablet or computer with a browser"]);
  return facts;
}
