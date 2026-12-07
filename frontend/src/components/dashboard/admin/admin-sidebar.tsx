"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { ADMIN_GROUPS, useAdminSection } from "./nav";

/** Grouped admin navigation, shown in the dashboard sidebar while the Admin
 *  Panel is open (replaces the regular dashboard links). */
export function AdminSidebar({ onNavigate }: { onNavigate?: () => void }) {
  const [section, go] = useAdminSection();
  return (
    <nav aria-label="Admin sections" className="flex flex-col gap-5">
      <Link
        href="/dashboard"
        onClick={onNavigate}
        className="flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Back to dashboard
      </Link>
      {ADMIN_GROUPS.map((group) => (
        <div key={group.label}>
          <p className="mb-1.5 px-3.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">{group.label}</p>
          <div className="flex flex-col gap-0.5">
            {group.items.map((item) => {
              const active = item.key === section;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    go(item.key);
                    onNavigate?.();
                  }}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "group flex min-h-10 items-center gap-3 rounded-xl px-3.5 text-left text-sm font-medium transition-colors",
                    active ? "bg-primary/10 text-primary" : "text-slate-600 hover:bg-muted hover:text-foreground",
                  )}
                >
                  <item.icon
                    className={cn(
                      "h-[18px] w-[18px] shrink-0",
                      active ? "text-primary" : "text-slate-400 group-hover:text-foreground",
                    )}
                  />
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}
