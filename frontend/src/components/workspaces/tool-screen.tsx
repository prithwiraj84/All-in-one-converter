"use client";

import dynamic from "next/dynamic";
import type { ComponentType } from "react";
import type { WorkspaceKind } from "@/lib/tools-registry";

function Placeholder() {
  return <div className="h-[480px] animate-pulse rounded-2xl border border-border bg-card shadow-card" />;
}

type Screen = ComponentType<{ slug: string }>;
const screen = (load: () => Promise<Screen>) => dynamic(load, { loading: Placeholder, ssr: false });

// Each tool is its own download, so opening one never loads the others.
const SCREENS: Record<WorkspaceKind, Screen> = {
  // These two draw their first view on the server, as they always have.
  qr: dynamic(() => import("@/components/generators/qr-generator").then((m) => m.QrGenerator), { loading: Placeholder }),
  barcode: dynamic(() => import("@/components/generators/barcode-generator").then((m) => m.BarcodeGenerator), { loading: Placeholder }),
  "edit-pdf": screen(() => import("./pdf-editor").then((m) => m.EditPdf)),
  "sign-pdf": screen(() => import("./pdf-editor").then((m) => m.SignPdf)),
  "organize-pdf": screen(() => import("./pdf-pages").then((m) => m.OrganizePdf)),
  "delete-pdf-pages": screen(() => import("./pdf-pages").then((m) => m.DeletePages)),
  "extract-pdf-pages": screen(() => import("./pdf-pages").then((m) => m.ExtractPages)),
  "crop-pdf": screen(() => import("./pdf-crop").then((m) => m.CropPdf)),
  "fill-pdf-form": screen(() => import("./pdf-form").then((m) => m.FillPdfForm)),
  "redact-pdf": screen(() => import("./pdf-redact").then((m) => m.RedactPdf)),
  "compare-pdf": screen(() => import("./pdf-compare").then((m) => m.ComparePdf)),
  "crop-image": screen(() => import("./image-crop").then((m) => m.CropImage)),
  "passport-photo": screen(() => import("./passport-photo").then((m) => m.PassportPhoto)),
  "photo-collage": screen(() => import("./photo-collage").then((m) => m.PhotoCollage)),
  "exam-photo": screen(() => import("./exam-photo").then((m) => m.ExamPhoto)),
  "signature-resizer": screen(() => import("./exam-photo").then((m) => m.SignatureResizer)),
  "id-card": screen(() => import("./id-card").then((m) => m.IdCardSheet)),
  "gst-invoice": screen(() => import("./gst-invoice").then((m) => m.GstInvoice)),
  "rent-receipt": screen(() => import("./rent-receipt").then((m) => m.RentReceipt)),
  "resume-builder": screen(() => import("./resume-builder").then((m) => m.ResumeBuilder)),
  "chat-with-pdf": screen(() => import("./chat-with-pdf").then((m) => m.ChatWithPdf)),
  "word-counter": screen(() => import("./word-counter").then((m) => m.WordCounter)),
  "password-generator": screen(() => import("./password-generator").then((m) => m.PasswordGenerator)),
  "unit-converter": screen(() => import("./unit-converter").then((m) => m.UnitConverter)),
};

/** The tool's own screen (see `workspace` in the registry). */
export function ToolScreen({ kind, slug }: { kind: WorkspaceKind; slug: string }) {
  const Screen = SCREENS[kind];
  return <Screen slug={slug} />;
}
