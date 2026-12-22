"use client";

import { ArrowDown, ArrowUp, Plus, Trash2, UserRoundCheck } from "lucide-react";
import { buildResume, type ResumeData, type ResumeEntry } from "@/lib/docs/resume";
import { slugify } from "@/lib/generators/shared";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Segmented, ToggleField } from "@/components/generators/generator-ui";
import { AreaField, DocMaker, Field, Section, useDraft } from "./doc-maker";

const ENTRY: ResumeEntry = { title: "", place: "", dates: "", points: "" };
const EMPTY: ResumeData = {
  name: "", headline: "", email: "", phone: "", city: "", links: "", summary: "", jobs: [ENTRY], education: [ENTRY], projects: [], skills: "",
  extraTitle: "", extra: "", style: "modern", color: "#1e3a8a", educationFirst: false,
};
const COLORS = ["#1e3a8a", "#0f766e", "#7c2d12", "#6b21a8", "#111827"];

export function ResumeBuilder({ slug }: { slug: string }) {
  const { data: d, set, clear } = useDraft<ResumeData>("resume", EMPTY);
  return (
    <DocMaker
      slug={slug} icon={UserRoundCheck} title="Resume Builder" description="One column, easy to read for people and software"
      build={() => buildResume(d)} version={JSON.stringify(d)} filename={`${slugify(d.name || "my")}-resume.pdf`} saveLabel="Download resume PDF" onClear={clear} disabled={!d.name.trim()}
    >
      <Section title="Look">
        <Segmented className="w-full" value={d.style} onChange={(style) => set({ style })} options={[{ value: "modern", label: "Modern" }, { value: "classic", label: "Classic" }, { value: "compact", label: "Compact" }]} />
        <div className="flex items-center gap-2" role="radiogroup" aria-label="Colour">
          {COLORS.map((c) => <button key={c} type="button" role="radio" aria-checked={d.color === c} aria-label={c} onClick={() => set({ color: c })} className={cn("h-9 w-9 rounded-full border-2 ring-offset-2", d.color === c ? "border-white ring-2 ring-primary" : "border-transparent")} style={{ background: c }} />)}
          <input type="color" aria-label="Any colour" value={d.color} onChange={(e) => set({ color: e.target.value })} className="h-9 w-12 cursor-pointer rounded border border-border bg-transparent" />
        </div>
      </Section>
      <Section title="About you">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="r-name" label="Full name" value={d.name} onChange={(name) => set({ name })} autoComplete="name" />
          <Field id="r-head" label="Job title or goal" value={d.headline} onChange={(headline) => set({ headline })} placeholder="Accountant, Computer science student" />
          <Field id="r-email" label="Email" type="email" value={d.email} onChange={(email) => set({ email })} autoComplete="email" />
          <Field id="r-phone" label="Phone" type="tel" value={d.phone} onChange={(phone) => set({ phone })} autoComplete="tel" />
          <Field id="r-city" label="City" value={d.city} onChange={(city) => set({ city })} />
          <Field id="r-links" label="Link (optional)" value={d.links} onChange={(links) => set({ links })} placeholder="linkedin.com/in/you" />
        </div>
        <AreaField id="r-summary" label="Summary" value={d.summary} onChange={(summary) => set({ summary })} placeholder="Two or three sentences: what you do, how long you've done it, and what you're good at." />
      </Section>
      <Entries title="Experience" one="job" list={d.jobs} onChange={(jobs) => set({ jobs })} labels={["Job title", "Company, city", "Jun 2023 - Present"]} points={"Cut monthly closing time from 6 days to 3\nTrained 4 new team members"} />
      <Entries title="Education" one="course" list={d.education} onChange={(education) => set({ education })} labels={["Degree or class", "College or school", "2020 - 2024"]} points="CGPA 8.4 / 10" />
      <Entries title="Projects" one="project" list={d.projects} onChange={(projects) => set({ projects })} labels={["Project name", "Link or tools used", "2024"]} points="What you built and what came of it" />
      <Section title="Skills and more">
        <AreaField id="r-skills" label="Skills" value={d.skills} onChange={(skills) => set({ skills })} placeholder="Excel, Tally, GST filing, Python" hint="Use the same words as the job advert, where they are true for you." />
        <Field id="r-extra-title" label="Extra section heading (optional)" value={d.extraTitle} onChange={(extraTitle) => set({ extraTitle })} placeholder="Certificates, Languages, Awards" />
        <AreaField id="r-extra" label="Extra section, one point per line" value={d.extra} onChange={(extra) => set({ extra })} />
        <ToggleField label="Put education before experience" hint="Better for freshers and students." checked={d.educationFirst} onChange={(educationFirst) => set({ educationFirst })} />
      </Section>
    </DocMaker>
  );
}

function Entries({ title, one, list, onChange, labels, points }: { title: string; one: string; list: ResumeEntry[]; onChange: (l: ResumeEntry[]) => void; labels: [string, string, string]; points: string }) {
  const patch = (i: number, change: Partial<ResumeEntry>) => onChange(list.map((e, n) => (n === i ? { ...e, ...change } : e)));
  const move = (i: number, by: number) => {
    const next = [...list];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    onChange(next);
  };
  return (
    <Section title={title}>
      {list.map((e, i) => {
        const id = `${one}-${i}`;
        return (
          <div key={i} className="space-y-3 rounded-xl border border-border p-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-muted-foreground">{title} {i + 1}</p>
              <div className="flex">
                <Button variant="ghost" size="icon" className="h-10 w-10" aria-label="Move up" disabled={!i} onClick={() => move(i, -1)}><ArrowUp /></Button>
                <Button variant="ghost" size="icon" className="h-10 w-10" aria-label="Move down" disabled={i === list.length - 1} onClick={() => move(i, 1)}><ArrowDown /></Button>
                <Button variant="ghost" size="icon" className="h-10 w-10" aria-label={`Remove this ${one}`} onClick={() => onChange(list.filter((_, n) => n !== i))}><Trash2 /></Button>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id={`${id}-t`} label={labels[0]} value={e.title} onChange={(v) => patch(i, { title: v })} />
              <Field id={`${id}-p`} label={labels[1]} value={e.place} onChange={(v) => patch(i, { place: v })} />
            </div>
            <Field id={`${id}-d`} label="Dates" value={e.dates} maxLength={40} placeholder={labels[2]} onChange={(v) => patch(i, { dates: v })} />
            <AreaField id={`${id}-b`} label="Points, one per line" value={e.points} placeholder={points} onChange={(v) => patch(i, { points: v })} />
          </div>
        );
      })}
      <Button variant="outline" className="w-full" disabled={list.length >= 15} onClick={() => onChange([...list, ENTRY])}><Plus /> Add a {one}</Button>
    </Section>
  );
}
