"use client";

import Link from "next/link";
import { Clock, Star } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useFavorites } from "@/hooks/use-favorites";
import { getTool, type Tool } from "@/lib/tools-registry";

function Chip({ tool }: { tool: Tool }) {
  const Icon = tool.icon;
  return (
    <Link
      href={`/${tool.slug}`}
      className="group flex min-h-12 items-center gap-2.5 rounded-xl border border-border bg-card px-3 py-2 text-sm font-medium transition-colors hover:border-primary/40 hover:bg-primary/5"
    >
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-gradient text-white">
        <Icon className="h-4 w-4" />
      </span>
      <span className="truncate">{tool.title}</span>
    </Link>
  );
}

/** Starred tools and the tools used most recently, on the dashboard home. */
export function FavoriteTools({ recentSlugs }: { recentSlugs: string[] }) {
  const { favorites } = useFavorites();
  const fav = favorites.map((s) => getTool(s)).filter((t): t is Tool => Boolean(t));
  const recent = [...new Set(recentSlugs)]
    .map((s) => getTool(s))
    .filter((t): t is Tool => Boolean(t) && !favorites.includes(t!.slug))
    .slice(0, 6);

  return (
    <section className="mb-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2">
            <Star className="h-4 w-4 fill-amber-400 text-amber-400" /> Your favourites
          </CardTitle>
        </CardHeader>
        <CardContent>
          {fav.length ? (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {fav.slice(0, 8).map((t) => (
                <Chip key={t.slug} tool={t} />
              ))}
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
              Tap the <Star className="mx-0.5 inline h-4 w-4 -translate-y-px" /> on any tool to pin it here for one-click access.
            </p>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-primary" /> Recently used
          </CardTitle>
        </CardHeader>
        <CardContent>
          {recent.length ? (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {recent.map((t) => (
                <Chip key={t.slug} tool={t} />
              ))}
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
              Tools you use will show up here.
            </p>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
