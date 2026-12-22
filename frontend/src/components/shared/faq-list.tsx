import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Questions that open and close without JavaScript. The answers are always in
 * the page, so search engines and AI assistants can read and quote them.
 */
export function FaqList({ faqs, className }: { faqs: { question: string; answer: string }[]; className?: string }) {
  return (
    <div className={cn("divide-y divide-border rounded-2xl border border-border bg-card px-5 shadow-card sm:px-6", className)}>
      {faqs.map((faq, i) => (
        <details key={faq.question} open={i === 0} className="group">
          <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 text-left font-medium transition-colors hover:text-primary">
            <h3 className="text-base">{faq.question}</h3>
            <ChevronDown className="h-5 w-5 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180" />
          </summary>
          <p className="pb-5 text-[15px] leading-relaxed text-muted-foreground">{faq.answer}</p>
        </details>
      ))}
    </div>
  );
}
