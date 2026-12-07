import {
  FREE_PLAN,
  formatMb,
  formatMinutes,
  resolvePlan,
  retentionSummary,
  type CatalogPlan,
} from "./plan-catalog";

/**
 * Marketing and FAQ text that states limits uses placeholders, so it always
 * matches Admin Panel → Plans:
 *   {retention}       within 60 minutes on the Free plan and 1 day on paid plans
 *   {free_retention}  60 minutes
 *   {file_limits}     Free: 10 MB · Pro: 1 GB · Business: 5 GB per file
 */
export function fillPlanCopy(text: string, plans: CatalogPlan[]): string {
  if (!text.includes("{")) return text;
  const visible = plans.filter((p) => p.visible);
  return text
    .replaceAll("{retention}", retentionSummary(plans))
    .replaceAll("{free_retention}", formatMinutes(resolvePlan(plans, FREE_PLAN).retention_minutes))
    .replaceAll(
      "{file_limits}",
      `${(visible.length ? visible : plans).map((p) => `${p.name}: ${formatMb(p.max_file_mb)}`).join(" · ")} per file`,
    );
}

export function fillFaqs<T extends { question: string; answer: string }>(faqs: T[], plans: CatalogPlan[]): T[] {
  return faqs.map((f) => ({ ...f, answer: fillPlanCopy(f.answer, plans) }));
}

/** Rows for the API docs' plan table. */
export function planQuotaRows(plans: CatalogPlan[]) {
  return plans
    .filter((p) => p.visible)
    .map((p) => ({
      plan: p.name,
      fileSize: formatMb(p.max_file_mb),
      storage: formatMb(p.storage_mb),
      tasks: p.daily_tasks == null ? "Unlimited" : `${p.daily_tasks} / day`,
      retention: formatMinutes(p.retention_minutes),
      api: p.api_access,
    }));
}
