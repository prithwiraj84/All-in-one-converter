import type { FontFamily } from "./pdf-text";
import { Sheet } from "./sheet";

export interface ResumeEntry {
  title: string;
  place: string;
  dates: string;
  /** One point per line. */
  points: string;
}

export interface ResumeData {
  name: string;
  headline: string;
  email: string;
  phone: string;
  city: string;
  links: string;
  summary: string;
  jobs: ResumeEntry[];
  education: ResumeEntry[];
  projects: ResumeEntry[];
  skills: string;
  extraTitle: string;
  extra: string;
  style: "modern" | "classic" | "compact";
  color: string;
  educationFirst: boolean;
}

const LOOKS: Record<ResumeData["style"], { font: FontFamily; size: number; margin: number; centre: boolean; lead: number }> = {
  modern: { font: "sans", size: 10, margin: 46, centre: false, lead: 1.4 },
  classic: { font: "serif", size: 11, margin: 54, centre: true, lead: 1.32 },
  compact: { font: "sans", size: 9, margin: 36, centre: false, lead: 1.3 },
};

/** One column with plain headings: the order on the page is the order software reads it in. */
export async function buildResume(d: ResumeData): Promise<Blob> {
  const look = LOOKS[d.style];
  const s = await Sheet.create(undefined, look.margin);
  s.doc.setTitle(`${d.name || "Resume"} resume`);
  if (d.name) s.doc.setAuthor(d.name);
  const { left, inner } = s;
  const { font, size, lead } = look;
  const align = look.centre ? "center" : "left";

  await s.flow(d.name || "Your name", left, inner, { size: size * 2.3, bold: true, font, color: d.color, align });
  if (d.headline) await s.flow(d.headline, left, inner, { size: size * 1.15, font, color: "#334155", align }, 1.4);
  const contact = [d.email, d.phone, d.city, ...d.links.split("\n")].map((v) => v.trim()).filter(Boolean).join("  |  ");
  await s.flow(contact, left, inner, { size: size * 0.95, font, color: "#475569", align }, 1.5);

  const heading = async (title: string) => {
    s.need(size * 5);
    s.y += size * 1.1;
    await s.put(title.toUpperCase(), left, s.y, { size: size * 1.05, bold: true, font, color: d.color });
    s.y += size * 1.45;
    await s.rule(left, s.right, s.y, d.color, 0.8);
    s.y += size * 0.6;
  };
  const bullets = async (text: string) => {
    for (const raw of text.split("\n")) {
      const line = raw.replace(/^\s*[-•*]\s*/, "").trim();
      if (!line) continue;
      s.need(size * lead);
      await s.put("•", left + 4, s.y, { size, font });
      await s.flow(line, left + 16, inner - 16, { size, font }, lead);
    }
  };
  const entries = async (title: string, list: ResumeEntry[]) => {
    const filled = list.filter((e) => e.title || e.place || e.points.trim());
    if (!filled.length) return;
    await heading(title);
    for (const [i, e] of filled.entries()) {
      s.need(size * lead * 3);
      if (i) s.y += size * 0.6;
      const dates = e.dates ? (await s.text.width(e.dates, { size, font })) + 12 : 0;
      if (e.dates) await s.put(e.dates, left, s.y, { size, font, color: "#475569", align: "right", width: inner });
      await s.flow(e.title || e.place, left, inner - dates, { size: size * 1.05, bold: true, font }, lead);
      if (e.title && e.place) await s.flow(e.place, left, inner, { size, font, color: "#475569" }, lead);
      await bullets(e.points);
    }
  };

  if (d.summary.trim()) {
    await heading("Summary");
    await s.flow(d.summary.trim(), left, inner, { size, font }, lead);
  }
  if (d.educationFirst) await entries("Education", d.education);
  await entries("Experience", d.jobs);
  await entries("Projects", d.projects);
  if (!d.educationFirst) await entries("Education", d.education);
  if (d.skills.trim()) {
    await heading("Skills");
    await s.flow(d.skills.trim(), left, inner, { size, font }, lead);
  }
  if (d.extra.trim()) {
    await heading(d.extraTitle.trim() || "Other details");
    await bullets(d.extra);
  }
  return s.blob();
}
