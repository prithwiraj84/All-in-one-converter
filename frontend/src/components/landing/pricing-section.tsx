import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { Container } from "@/components/shared/container";
import { Reveal } from "@/components/shared/reveal";
import { SectionHeading } from "@/components/shared/section-heading";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PlanCta } from "@/components/landing/plan-cta";
import { getPlanCatalog } from "@/lib/plan-catalog-server";
import { formatRupees, periodLabel, FREE_PLAN } from "@/lib/plan-catalog";
import { getSiteSettings } from "@/lib/site-settings";
import { cn } from "@/lib/utils";

// Static class names so Tailwind keeps them. 5+ plans flow 3 per row.
const GRID = {
  1: "md:grid-cols-1 md:max-w-md md:mx-auto",
  2: "md:grid-cols-2 md:max-w-4xl md:mx-auto",
  3: "md:grid-cols-3",
  4: "md:grid-cols-2 xl:grid-cols-4",
  5: "md:grid-cols-2 lg:grid-cols-3",
} as const;

/** Pricing cards, straight from Admin Panel → Plans (visible plans, in order). */
export async function PricingSection() {
  const [catalog, site] = await Promise.all([getPlanCatalog(), getSiteSettings()]);
  const plans = catalog.filter((p) => p.visible);
  const grid = GRID[Math.min(Math.max(plans.length, 1), 5) as 1 | 2 | 3 | 4 | 5];

  return (
    <section id="pricing" className="relative overflow-hidden py-20 sm:py-24">
      {/* Background accents */}
      <div className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute left-1/2 top-0 h-80 w-[44rem] -translate-x-1/2 rounded-full bg-brand-gradient opacity-[0.07] blur-[120px]" />
        <div className="absolute inset-0 bg-grid opacity-40" />
      </div>

      <Container size="wide">
        <SectionHeading
          eyebrow="Pricing"
          title="Simple, transparent pricing"
          description="Start free and upgrade only when you need more. No hidden fees, no surprises — plans don't renew automatically."
        />

        <div className={cn("mt-14 grid items-stretch gap-6 lg:gap-8", grid)}>
          {plans.map((plan, index) => {
            const highlighted = Boolean(plan.badge);
            const isFree = plan.price === 0;
            const forSale = plan.purchasable && plan.price > 0;

            return (
              <Reveal key={plan.key} direction="up" delay={index * 0.12} className="flex">
                <div
                  className={cn(
                    "relative flex h-full w-full flex-col rounded-2xl border p-7 transition-all duration-300",
                    highlighted
                      ? "border-primary/40 bg-gradient-to-b from-primary/[0.06] via-card to-card shadow-glow ring-2 ring-primary md:-translate-y-2 md:scale-[1.03]"
                      : "border-border bg-card shadow-card hover:-translate-y-1 hover:shadow-card-hover",
                  )}
                >
                  {highlighted && (
                    <Badge
                      variant="default"
                      className="absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap bg-brand-gradient bg-[length:200%_200%] px-3 py-1 text-white shadow-glow"
                    >
                      {plan.badge}
                    </Badge>
                  )}

                  <h3 className="font-display text-lg font-semibold tracking-tight text-foreground">{plan.name}</h3>

                  <div className="mt-4 flex items-end gap-1">
                    <span
                      className={cn(
                        "font-display text-4xl font-bold tracking-tight sm:text-5xl",
                        highlighted ? "text-gradient" : "text-foreground",
                      )}
                    >
                      {isFree ? "Free" : formatRupees(plan.price)}
                    </span>
                    {!isFree && (
                      <span className="mb-1.5 text-sm font-medium text-muted-foreground">
                        /{periodLabel(plan.period_days)}
                      </span>
                    )}
                  </div>

                  {plan.description && (
                    <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{plan.description}</p>
                  )}

                  <ul className="mt-7 flex flex-1 flex-col gap-3.5">
                    {plan.features.map((feature) => (
                      <li key={feature} className="flex items-start gap-3 text-sm text-foreground">
                        <CheckCircle2
                          className={cn("mt-0.5 h-5 w-5 shrink-0", highlighted ? "text-primary" : "text-success")}
                        />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>

                  {forSale ? (
                    <PlanCta
                      plan={plan.key}
                      defaultCta={plan.cta || `Get ${plan.name}`}
                      variant={highlighted ? "gradient" : "outline"}
                    />
                  ) : plan.key === FREE_PLAN ? (
                    <Button asChild size="lg" variant={highlighted ? "gradient" : "outline"} className="mt-8 w-full">
                      <Link href="/signup">{plan.cta || "Start Free"}</Link>
                    </Button>
                  ) : (
                    // Visible but not sold online (e.g. a custom or partner plan).
                    <Button asChild size="lg" variant="outline" className="mt-8 w-full">
                      <a href={`mailto:${site.contact_email}?subject=${encodeURIComponent(`${plan.name} plan`)}`}>
                        {plan.cta || "Contact us"}
                      </a>
                    </Button>
                  )}
                </div>
              </Reveal>
            );
          })}
        </div>
      </Container>
    </section>
  );
}
