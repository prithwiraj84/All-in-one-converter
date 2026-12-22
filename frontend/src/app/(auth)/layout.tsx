import Link from "next/link";
import { ArrowLeft, ShieldCheck, Zap, Trash2 } from "lucide-react";
import { Logo } from "@/components/shared/logo";
import { getPlanCatalog } from "@/lib/plan-catalog-server";
import { fillPlanCopy } from "@/lib/plan-copy";

/** Split-screen auth shell: form on the left, brand panel on the right. */
export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const plans = await getPlanCatalog();
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      {/* Form side */}
      <div className="flex min-w-0 flex-col px-4 py-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-12 sm:py-8">
        <div className="flex items-center justify-between gap-2">
          <Logo />
          <Link
            href="/"
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" /> Back home
          </Link>
        </div>
        <div className="flex flex-1 items-center justify-center py-6 sm:py-12">
          <div className="w-full min-w-0 max-w-sm">{children}</div>
        </div>
      </div>

      {/* Brand side */}
      <div className="relative hidden overflow-hidden bg-foreground lg:block">
        <div className="absolute inset-0 bg-brand-gradient bg-[length:200%_200%] opacity-90 animate-gradient-shift" />
        <div className="absolute inset-0 bg-grid opacity-10" />
        <div className="relative flex h-full flex-col justify-between p-12 text-white">
          <div />
          <div className="space-y-6">
            <h2 className="font-display text-3xl font-bold leading-tight">
              All your file tools.
              <br />
              One powerful platform.
            </h2>
            <p className="max-w-md text-white/80">
              Join 50,000+ people converting, compressing and editing files every day — securely
              and beautifully.
            </p>
            <ul className="space-y-3">
              {[
                { icon: Zap, text: "100+ tools, lightning fast" },
                { icon: ShieldCheck, text: "Encrypted, private processing" },
                { icon: Trash2, text: fillPlanCopy("Free files auto-deleted in {free_retention}", plans) },
              ].map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-center gap-3 text-white/90">
                  <span className="grid h-8 w-8 place-items-center rounded-lg bg-white/15">
                    <Icon className="h-4 w-4" />
                  </span>
                  {text}
                </li>
              ))}
            </ul>
          </div>
          <p className="text-sm text-white/60">© {new Date().getFullYear()} All in one converter</p>
        </div>
      </div>
    </div>
  );
}
