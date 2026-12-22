"use client";

import { PlusSquare, Share } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/** iPhone and iPad have no install prompt, so this shows where the menu item is. */
export function IosInstallDialog({ siteName, onClose }: { siteName: string; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add {siteName} to your Home Screen</DialogTitle>
          <DialogDescription>It opens like an app — no App Store needed. Takes 10 seconds.</DialogDescription>
        </DialogHeader>
        <DialogBody>
          <ol className="space-y-4 text-sm text-slate-700">
            <li className="flex items-start gap-3">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-bold text-primary">1</span>
              <span>
                Tap the <Share className="mx-0.5 inline h-4 w-4 -translate-y-0.5 text-primary" /> <b>Share</b> button in
                Safari (bottom of the screen on iPhone, top on iPad).
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-bold text-primary">2</span>
              <span>
                Scroll down and tap <PlusSquare className="mx-0.5 inline h-4 w-4 -translate-y-0.5 text-primary" />{" "}
                <b>Add to Home Screen</b>.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-bold text-primary">3</span>
              <span>
                Tap <b>Add</b>. The app icon appears on your Home Screen.
              </span>
            </li>
          </ol>
        </DialogBody>
        <DialogFooter>
          <DialogClose asChild>
            <Button>Got it</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
