"use client";

import * as React from "react";
import { Loader2, Star, ThumbsDown, ThumbsUp } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { sendFeedback } from "@/lib/account-api";
import { googleDriveEnabled, saveToGoogleDrive } from "@/lib/cloud-pickers";
import { useFavorites } from "@/hooks/use-favorites";

/* ── Thumbs up / down after a result ───────────────────────────── */
const REASONS = [
  { key: "wrong_output", label: "Wrong result" },
  { key: "quality", label: "Poor quality" },
  { key: "too_slow", label: "Too slow" },
  { key: "error", label: "It failed" },
  { key: "other", label: "Something else" },
] as const;

export function FeedbackThumbs({ tool }: { tool: string }) {
  const [step, setStep] = React.useState<"ask" | "why" | "done">("ask");
  const [reason, setReason] = React.useState<string>("");
  const [comment, setComment] = React.useState("");

  function up() {
    void sendFeedback({ tool, rating: 1 });
    setStep("done");
  }

  function submitDown() {
    void sendFeedback({ tool, rating: -1, reason, comment: comment.trim() });
    setStep("done");
  }

  if (step === "done") {
    return <p className="text-center text-sm text-muted-foreground">Thanks for the feedback — it helps us improve this tool.</p>;
  }
  if (step === "why") {
    return (
      <div className="space-y-3 rounded-xl border border-border p-4">
        <p className="text-sm font-medium">What went wrong?</p>
        <div className="flex flex-wrap gap-2">
          {REASONS.map((r) => (
            <button
              key={r.key}
              type="button"
              onClick={() => setReason(r.key)}
              aria-pressed={reason === r.key}
              className={cn(
                "min-h-9 rounded-full border px-3 text-sm transition-colors",
                reason === r.key ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-muted",
              )}
            >
              {r.label}
            </button>
          ))}
        </div>
        <textarea
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          maxLength={500}
          rows={2}
          placeholder="Tell us more (optional)"
          className="w-full rounded-lg border border-input bg-background px-3 py-2 text-base sm:text-sm"
        />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={() => setStep("ask")}>
            Back
          </Button>
          <Button type="button" size="sm" onClick={submitDown} disabled={!reason}>
            Send
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className="flex items-center justify-center gap-3 text-sm text-muted-foreground">
      <span>Was this helpful?</span>
      <Button type="button" variant="outline" size="sm" className="h-9 w-9 rounded-full p-0" onClick={up} aria-label="Yes, helpful">
        <ThumbsUp className="h-4 w-4" />
      </Button>
      <Button type="button" variant="outline" size="sm" className="h-9 w-9 rounded-full p-0" onClick={() => setStep("why")} aria-label="No, not helpful">
        <ThumbsDown className="h-4 w-4" />
      </Button>
    </div>
  );
}

/* ── Save a result to Google Drive ─────────────────────────────── */
export function SaveToDriveButton({ url, filename, className }: { url: string; filename: string; className?: string }) {
  const [busy, setBusy] = React.useState(false);
  if (!googleDriveEnabled()) return null;

  async function save() {
    setBusy(true);
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error("The file isn't available any more.");
      const link = await saveToGoogleDrive(await res.blob(), filename);
      toast.success("Saved to your Google Drive", {
        action: link ? { label: "Open", onClick: () => window.open(link, "_blank", "noopener") } : undefined,
      });
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button type="button" variant="outline" size="lg" className={className} onClick={save} disabled={busy}>
      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <span aria-hidden>☁️</span>} Save to Drive
    </Button>
  );
}

/* ── Favourite star ────────────────────────────────────────────── */
export function FavoriteButton({ slug, title, className }: { slug: string; title: string; className?: string }) {
  const { isFavorite, toggle } = useFavorites();
  const on = isFavorite(slug);
  return (
    <button
      type="button"
      onClick={() => {
        const now = toggle(slug);
        toast.success(now ? `${title} added to your favourites` : `${title} removed from favourites`);
      }}
      aria-pressed={on}
      aria-label={on ? `Remove ${title} from favourites` : `Add ${title} to favourites`}
      title={on ? "Remove from favourites" : "Add to favourites"}
      className={cn(
        "grid h-9 w-9 shrink-0 place-items-center rounded-lg transition-colors hover:bg-muted",
        on ? "text-amber-500" : "text-muted-foreground",
        className,
      )}
    >
      <Star className={cn("h-5 w-5", on && "fill-current")} />
    </button>
  );
}
