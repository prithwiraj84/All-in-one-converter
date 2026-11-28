"use client";

import * as React from "react";
import { CheckCircle2, CircleDashed, ExternalLink, ImageUp, Loader2, RotateCcw, Save, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { AnnouncementBar } from "@/components/layout/announcement-bar";
import { InstallAppButton } from "@/components/pwa/install-app-button";
import { cn } from "@/lib/utils";
import { adminApi, refreshLiveSite } from "@/lib/admin-api";
import { iconUrls, type AnnouncementTone, type SiteSettings } from "@/lib/site-settings-shared";
import { Card, ErrorNote, Field, fmtDateTime, useAdminData } from "./shared";

const MAX_ICON_BYTES = 5 * 1024 * 1024;
type Form = Omit<SiteSettings, "icon" | "updated_at">;

function toForm(s: SiteSettings): Form {
  return {
    site_name: s.site_name,
    short_name: s.short_name,
    tagline: s.tagline,
    description: s.description,
    contact_email: s.contact_email,
    theme_color: s.theme_color,
    background_color: s.background_color,
    announcement: { ...s.announcement },
  };
}

function ColorField({ id, label, hint, value, onChange }: { id: string; label: string; hint: string; value: string; onChange: (v: string) => void }) {
  const valid = /^#[0-9a-f]{6}$/i.test(value);
  return (
    <Field label={label} htmlFor={id} hint={hint}>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={`${label} picker`}
          value={valid ? value : "#000000"}
          onChange={(e) => onChange(e.target.value)}
          className="h-11 w-14 shrink-0 cursor-pointer rounded-lg border border-input bg-white p-1"
        />
        <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} maxLength={7} className={cn("font-mono uppercase", !valid && "border-red-400")} />
      </div>
    </Field>
  );
}

/** What the icon looks like in a browser tab and on a phone's home screen. */
function IconPreviews({ settings, form }: { settings: SiteSettings; form: Form }) {
  const icons = iconUrls(settings);
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="rounded-xl border border-slate-200 bg-slate-100 p-3">
        <p className="mb-2 text-xs font-medium text-slate-500">Browser tab</p>
        <div className="flex items-center gap-2 rounded-t-lg bg-white px-3 py-2 shadow-sm">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={icons.png32 ?? icons.icon192} alt="" className="h-4 w-4 rounded-sm object-contain" />
          <span className="truncate text-xs text-slate-700">{form.site_name || "Site name"}</span>
        </div>
      </div>
      <div className="rounded-xl p-3" style={{ background: "linear-gradient(135deg,#1e293b,#334155)" }}>
        <p className="mb-2 text-xs font-medium text-slate-300">Phone home screen</p>
        <div className="flex w-20 flex-col items-center gap-1.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={icons.maskable} alt="" className="h-14 w-14 rounded-2xl object-cover shadow-lg" />
          <span className="w-full truncate text-center text-[11px] text-white">{form.short_name || "App"}</span>
        </div>
      </div>
    </div>
  );
}

function PwaStatus({ settings }: { settings: SiteSettings }) {
  const [sw, setSw] = React.useState<"checking" | "on" | "off">("checking");
  React.useEffect(() => {
    if (!("serviceWorker" in navigator)) return setSw("off");
    navigator.serviceWorker
      .getRegistration("/")
      .then((r) => setSw(r ? "on" : "off"))
      .catch(() => setSw("off"));
  }, []);
  const icons = iconUrls(settings);
  const items = [
    { ok: true, label: "App manifest (name, colors, icons)", note: <a href="/manifest.webmanifest" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">View <ExternalLink className="h-3 w-3" /></a> },
    { ok: true, label: icons.custom ? "App icons from your uploaded image" : "App icons (built-in default)" },
    {
      ok: sw === "on",
      label: "Offline support (service worker)",
      note: sw === "off" ? <span className="text-slate-400">turns on in the live site</span> : null,
    },
  ];
  return (
    <Card title="Installable app (PWA)">
      <p className="mb-3 text-sm text-slate-600">
        Visitors can install the website like an app on phones, tablets and computers — it gets its own icon and opens
        in its own window. The <b>Install app</b> button appears automatically in the footer and phone menu on supported
        browsers (Chrome, Edge, Samsung Internet, and Safari on iPhone/iPad via “Add to Home Screen”).
      </p>
      <ul className="space-y-2">
        {items.map((i) => (
          <li key={i.label} className="flex flex-wrap items-center gap-2 text-sm">
            {i.ok ? <CheckCircle2 className="h-4 w-4 text-emerald-500" /> : <CircleDashed className="h-4 w-4 text-slate-400" />}
            <span className="text-slate-700">{i.label}</span>
            {i.note && <span className="text-xs">{i.note}</span>}
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
        <Smartphone className="h-4 w-4 text-slate-400" />
        <span className="text-sm text-slate-600">On this device:</span>
        <InstallAppButton showInstalled />
        <span className="text-xs text-slate-400">(nothing shows if this browser can't install apps)</span>
      </div>
    </Card>
  );
}

export function SiteSection({ refreshKey }: { refreshKey: number }) {
  const { data, error, loading, setData } = useAdminData(() => adminApi.site(), [refreshKey]);
  const [form, setForm] = React.useState<Form | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const [iconBusy, setIconBusy] = React.useState<"upload" | "reset" | null>(null);
  const fileInput = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (data) setForm(toForm(data));
  }, [data]);

  if (!data || !form) {
    return (
      <div className="space-y-4">
        <ErrorNote error={error} />
        {loading && (
          <div className="flex items-center justify-center gap-2 py-20 text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin" /> Loading…
          </div>
        )}
      </div>
    );
  }

  const settings = data;
  const dirty = JSON.stringify(form) !== JSON.stringify(toForm(settings));
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));
  const setAnn = (patch: Partial<Form["announcement"]>) =>
    setForm((f) => (f ? { ...f, announcement: { ...f.announcement, ...patch } } : f));

  async function afterChange(next: SiteSettings, message: string) {
    setData(next);
    const live = await refreshLiveSite();
    toast.success(live ? `${message} It's live on the website now.` : `${message} The website updates within 5 minutes.`);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    setSaveError(null);
    try {
      await afterChange(await adminApi.saveSite(form), "Settings saved.");
    } catch (err) {
      setSaveError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function onIconPicked(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!/^image\/(png|jpe?g|webp|gif|bmp)$/i.test(file.type)) {
      toast.error("Please choose a PNG, JPG or WebP image.");
      return;
    }
    if (file.size > MAX_ICON_BYTES) {
      toast.error("That image is larger than 5 MB.");
      return;
    }
    setIconBusy("upload");
    try {
      await afterChange(await adminApi.uploadIcon(file), "New icon uploaded.");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setIconBusy(null);
    }
  }

  async function resetIcon() {
    setIconBusy("reset");
    try {
      await afterChange(await adminApi.resetIcon(), "Icon reset to the default.");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setIconBusy(null);
    }
  }

  const icons = iconUrls(settings);
  const a = form.announcement;

  return (
    <form onSubmit={save} className="space-y-5 pb-20">
      <ErrorNote error={error} />

      <Card title="Website & app icon">
        <div className="grid gap-5 lg:grid-cols-[auto_1fr]">
          <div className="flex items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={icons.icon192} alt="Current site icon" className="h-24 w-24 rounded-2xl border border-slate-200 bg-white object-contain p-1" />
            <div className="space-y-2">
              <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={onIconPicked} />
              <Button type="button" onClick={() => fileInput.current?.click()} disabled={!!iconBusy}>
                {iconBusy === "upload" ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageUp className="h-4 w-4" />}
                {icons.custom ? "Replace icon" : "Upload icon"}
              </Button>
              {icons.custom && (
                <Button type="button" variant="ghost" size="sm" onClick={resetIcon} disabled={!!iconBusy} className="flex">
                  {iconBusy === "reset" ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
                  Use default icon
                </Button>
              )}
            </div>
          </div>
          <div className="space-y-3">
            <p className="text-sm text-slate-600">
              Upload one <b>square image</b> (PNG with a transparent background works best, at least 512 × 512 px, up to
              5 MB). We automatically make every size needed: the browser tab icon, the iPhone home-screen icon and the
              installed-app icons.
            </p>
            <IconPreviews settings={settings} form={form} />
          </div>
        </div>
      </Card>

      <Card title="Name & contact">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Website name" htmlFor="site-name" hint="Shown in the logo, browser tab, footer and installed app.">
            <Input id="site-name" value={form.site_name} onChange={(e) => set("site_name", e.target.value)} maxLength={60} required />
          </Field>
          <Field label="Short name" htmlFor="short-name" hint="Shown under the app icon on phones (keep it under 12 letters).">
            <Input id="short-name" value={form.short_name} onChange={(e) => set("short_name", e.target.value)} maxLength={30} required />
          </Field>
          <Field label="Tagline" htmlFor="tagline" hint="A short slogan, shown in the footer and search results.">
            <Input id="tagline" value={form.tagline} onChange={(e) => set("tagline", e.target.value)} maxLength={120} />
          </Field>
          <Field label="Contact email" htmlFor="contact-email" hint="Used for the footer's Contact link.">
            <Input id="contact-email" type="email" value={form.contact_email} onChange={(e) => set("contact_email", e.target.value)} required />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Description" htmlFor="description" hint={`Shown by Google and when the link is shared. ${form.description.length}/300`}>
              <Textarea id="description" rows={3} value={form.description} onChange={(e) => set("description", e.target.value)} maxLength={300} />
            </Field>
          </div>
        </div>
      </Card>

      <Card title="Installed app colors">
        <div className="grid gap-4 sm:grid-cols-2">
          <ColorField id="theme-color" label="Title bar color" hint="Color of the installed app's window / status bar." value={form.theme_color} onChange={(v) => set("theme_color", v)} />
          <ColorField id="bg-color" label="Splash background" hint="Background while the app opens, and behind your icon on Android." value={form.background_color} onChange={(v) => set("background_color", v)} />
        </div>
      </Card>

      <Card title="Announcement bar">
        <div className="space-y-4">
          <label className="flex cursor-pointer items-center gap-3">
            <input type="checkbox" checked={a.enabled} onChange={(e) => setAnn({ enabled: e.target.checked })} className="peer sr-only" />
            <span className="relative h-6 w-11 shrink-0 rounded-full bg-slate-300 transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:bg-primary peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-ring" />
            <span className="text-sm font-medium text-slate-800">Show a banner at the top of every page</span>
          </label>
          <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
            <Field label="Message" htmlFor="ann-text" hint={`${a.text.length}/200`}>
              <Input id="ann-text" value={a.text} onChange={(e) => setAnn({ text: e.target.value })} maxLength={200} placeholder="e.g. New: QR code generator is here!" />
            </Field>
            <Field label="Style" htmlFor="ann-tone">
              <Select id="ann-tone" value={a.tone} onChange={(e) => setAnn({ tone: e.target.value as AnnouncementTone })}>
                <option value="info">Blue — news</option>
                <option value="success">Green — good news</option>
                <option value="warning">Yellow — heads-up</option>
              </Select>
            </Field>
          </div>
          <Field label="Link (optional)" htmlFor="ann-link" hint="A page on this site like /tools, or a full address starting with https://">
            <Input id="ann-link" value={a.link} onChange={(e) => setAnn({ link: e.target.value })} maxLength={300} placeholder="/tools" />
          </Field>
          {a.text.trim() && (
            <div>
              <p className="mb-1.5 text-xs font-medium text-slate-500">Preview</p>
              <div className="overflow-hidden rounded-lg border border-slate-200">
                <AnnouncementBar announcement={{ ...a, enabled: true }} preview />
              </div>
            </div>
          )}
        </div>
      </Card>

      <PwaStatus settings={settings} />

      {/* Sticky save bar */}
      <div className="sticky bottom-3 z-10 flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-lg backdrop-blur sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-slate-500">
          {saveError ? (
            <span className="font-medium text-red-600">{saveError}</span>
          ) : dirty ? (
            "You have unsaved changes."
          ) : (
            `Last saved ${settings.updated_at ? fmtDateTime(settings.updated_at) : "— never (using defaults)"}`
          )}
        </p>
        <div className="flex gap-2">
          {dirty && (
            <Button type="button" variant="outline" onClick={() => setForm(toForm(settings))} disabled={saving}>
              Undo changes
            </Button>
          )}
          <Button type="submit" disabled={!dirty || saving} className="flex-1 sm:flex-none">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save changes
          </Button>
        </div>
      </div>
    </form>
  );
}
