"use client";

import Link from "next/link";
import { Layers } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAppMode } from "@/hooks/use-app-mode";
import { iconUrls } from "@/lib/site-settings-shared";
import { useSiteSettings } from "@/providers/site-settings-provider";

/** Site logo: the admin's uploaded icon (or the built-in mark) plus the site
 *  name, whose last word gets the brand gradient. */
export function Logo({ className, showText = true }: { className?: string; showText?: boolean }) {
  const site = useSiteSettings();
  const app = useAppMode();
  const icons = iconUrls(site);
  const name = site.site_name.trim();
  const cut = name.lastIndexOf(" ");
  const [lead, last] = cut > 0 ? [name.slice(0, cut), name.slice(cut)] : ["", name];

  return (
    <Link href={app ? "/app" : "/"} className={cn("group flex items-center gap-2.5", className)} aria-label={`${name} home`}>
      {icons.custom ? (
        // eslint-disable-next-line @next/next/no-img-element -- tiny remote icon, no optimisation needed
        <img
          src={icons.icon192}
          alt=""
          width={36}
          height={36}
          className="h-9 w-9 rounded-xl object-contain transition-transform group-hover:scale-105"
        />
      ) : (
        <span className="relative grid h-9 w-9 place-items-center rounded-xl bg-brand-gradient bg-[length:200%_200%] shadow-glow transition-transform group-hover:scale-105">
          <Layers className="h-5 w-5 text-white" strokeWidth={2.4} />
          <span className="absolute inset-0 rounded-xl ring-1 ring-inset ring-white/30" />
        </span>
      )}
      {showText && (
        <span className="max-w-[11rem] truncate text-[15px] font-semibold leading-none tracking-tight sm:max-w-none">
          {lead}
          <span className="text-gradient">{last}</span>
        </span>
      )}
    </Link>
  );
}
