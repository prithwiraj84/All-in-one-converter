"use client";

import * as React from "react";
import { Copy, Link2, Lock, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { listShares, revokeShare, type ShareLink } from "@/lib/account-api";

const STATE_LABEL: Record<string, string> = { active: "Active", expired: "Expired", used_up: "Limit reached", revoked: "Turned off" };

/** The user's share links in My Files: copy, see downloads, turn off. */
export function MyShareLinks() {
  const [links, setLinks] = React.useState<ShareLink[] | null>(null);

  const load = React.useCallback(() => {
    listShares()
      .then((r) => setLinks(r.links))
      .catch(() => setLinks([]));
  }, []);
  React.useEffect(load, [load]);

  if (!links || links.length === 0) return null;

  return (
    <Card className="mt-6">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2">
          <Link2 className="h-4 w-4 text-primary" /> Your share links
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="divide-y divide-border">
          {links.map((l) => {
            const active = l.state === "active";
            return (
              <li key={l.id} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 truncate text-sm font-semibold">
                    {l.has_password && <Lock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
                    {l.filename}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {l.downloads} download{l.downloads === 1 ? "" : "s"}
                    {l.max_downloads ? ` of ${l.max_downloads}` : ""} · until{" "}
                    {new Date(l.expires_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
                  </p>
                </div>
                <Badge variant={active ? "success" : "muted"}>{STATE_LABEL[l.state ?? "active"]}</Badge>
                {active && (
                  <div className="flex gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-9 px-2"
                      aria-label={`Copy link for ${l.filename}`}
                      onClick={() => navigator.clipboard.writeText(l.url).then(() => toast.success("Link copied"))}
                    >
                      <Copy className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-9 px-2 text-red-600 hover:bg-red-50"
                      aria-label={`Turn off link for ${l.filename}`}
                      onClick={async () => {
                        try {
                          await revokeShare(l.id);
                          toast.success("Link turned off — it no longer works.");
                          load();
                        } catch (e) {
                          toast.error((e as Error).message);
                        }
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
