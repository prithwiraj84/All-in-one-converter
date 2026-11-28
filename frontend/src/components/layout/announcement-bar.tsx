"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Megaphone, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Announcement } from "@/lib/site-settings-shared";

const TONES = {
  info: "bg-blue-600 text-white",
  success: "bg-emerald-600 text-white",
  warning: "bg-amber-400 text-amber-950",
} as const;

const STORAGE_KEY = "aio-announcement-dismissed";

/** Dismissal is remembered per message, so a new announcement shows again. */
function messageId(a: Announcement): string {
  let h = 0;
  for (const ch of `${a.text}|${a.link}`) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return String(h);
}

/** Site-wide banner an admin turns on in Admin Panel → Site & app. */
export function AnnouncementBar({ announcement, preview = false }: { announcement: Announcement; preview?: boolean }) {
  const [hidden, setHidden] = React.useState(false);
  const id = messageId(announcement);

  React.useEffect(() => {
    if (preview) return;
    try {
      setHidden(localStorage.getItem(STORAGE_KEY) === id);
    } catch {
      /* storage blocked — just show it */
    }
  }, [id, preview]);

  if (!announcement.enabled && !preview) return null;
  if (!announcement.text.trim() || hidden) return null;

  function dismiss() {
    setHidden(true);
    if (preview) return;
    try {
      localStorage.setItem(STORAGE_KEY, id);
    } catch {
      /* ignore */
    }
  }

  const link = announcement.link.trim();
  const internal = link.startsWith("/") && !link.startsWith("//");
  const linkCls = "inline-flex shrink-0 items-center gap-1 font-semibold underline underline-offset-2 hover:no-underline";

  return (
    <div role="region" aria-label="Announcement" className={cn("relative", TONES[announcement.tone] ?? TONES.info)}>
      <div className="mx-auto flex max-w-7xl items-center justify-center gap-x-3 gap-y-1 px-12 py-2.5 text-center text-sm sm:px-14">
        <Megaphone className="hidden h-4 w-4 shrink-0 sm:block" aria-hidden />
        <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
          <span>{announcement.text}</span>
          {link &&
            (internal ? (
              <Link href={link} className={linkCls}>
                Learn more <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <a href={link} target="_blank" rel="noopener noreferrer" className={linkCls}>
                Learn more <ArrowRight className="h-3.5 w-3.5" />
              </a>
            ))}
        </p>
      </div>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss announcement"
        className="absolute right-2 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-lg opacity-80 transition hover:bg-black/10 hover:opacity-100"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
