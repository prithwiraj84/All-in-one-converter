"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import {
  Activity,
  CreditCard,
  Database,
  FileText,
  FolderOpen,
  Gift,
  GraduationCap,
  MessageSquareHeart,
  KeyRound,
  Layers,
  LayoutDashboard,
  LineChart,
  Mail,
  Palette,
  ScrollText,
  Server,
  TicketPercent,
  Triangle,
  Users,
  UsersRound,
  Wrench,
  type LucideIcon,
} from "lucide-react";

export interface AdminSectionInfo {
  key: string;
  label: string;
  icon: LucideIcon;
  description: string;
}

export interface AdminGroup {
  label: string;
  items: AdminSectionInfo[];
}

/** Admin Panel sections, grouped the way the sidebar shows them. */
export const ADMIN_GROUPS: AdminGroup[] = [
  {
    label: "Overview",
    items: [
      { key: "overview", label: "Dashboard", icon: LayoutDashboard, description: "Your business at a glance — revenue, customers and health." },
      { key: "revenue", label: "Revenue", icon: LineChart, description: "Plan sales, ad earnings, conversion and coupons over time." },
    ],
  },
  {
    label: "Sales",
    items: [
      { key: "plans", label: "Plans & pricing", icon: Layers, description: "Create and edit plans — price, limits, features and the pricing page." },
      { key: "payments", label: "Payments", icon: CreditCard, description: "Every payment received through Razorpay." },
      { key: "coupons", label: "Coupons", icon: TicketPercent, description: "Discount codes, automatic offers and share links." },
      { key: "invoices", label: "Invoices & GST", icon: FileText, description: "Your business details and the invoices issued for every payment." },
    ],
  },
  {
    label: "Growth",
    items: [
      { key: "referrals", label: "Referrals", icon: Gift, description: "Invite-a-friend rewards: settings and every referral." },
      { key: "students", label: "Students", icon: GraduationCap, description: "Verify student emails and give students a free plan." },
    ],
  },
  {
    label: "Customers",
    items: [
      { key: "users", label: "Users", icon: Users, description: "Accounts, plans and invitations." },
      { key: "teams", label: "Teams", icon: UsersRound, description: "Team workspaces and their members." },
      { key: "keys", label: "API keys", icon: KeyRound, description: "REST API keys issued to customers." },
    ],
  },
  {
    label: "Website",
    items: [
      { key: "site", label: "Site & app", icon: Palette, description: "Name, icon, colors, announcement banner and installable app." },
      { key: "email", label: "Email", icon: Mail, description: "Check that emails are delivered instantly and send a test." },
    ],
  },
  {
    label: "Activity",
    items: [
      { key: "files", label: "Files & history", icon: FolderOpen, description: "Stored files and conversion history." },
      { key: "tools", label: "Tool usage", icon: Wrench, description: "Which tools people use most." },
      { key: "feedback", label: "Feedback", icon: MessageSquareHeart, description: "Thumbs up / down after conversions — spot broken tools fast." },
    ],
  },
  {
    label: "System",
    items: [
      { key: "system", label: "Server health", icon: Server, description: "CPU, memory, disk and limits of the backend." },
      { key: "observability", label: "Observability", icon: Activity, description: "Error tracking and request metrics." },
      { key: "logs", label: "Logs", icon: ScrollText, description: "Recent backend, frontend and admin activity." },
      { key: "supabase", label: "Supabase", icon: Database, description: "Database, storage and auth status." },
      { key: "vercel", label: "Vercel", icon: Triangle, description: "Frontend hosting." },
    ],
  },
];

export const ADMIN_SECTIONS: AdminSectionInfo[] = ADMIN_GROUPS.flatMap((g) => g.items);

export function sectionInfo(key: string | null | undefined): AdminSectionInfo {
  return ADMIN_SECTIONS.find((s) => s.key === key) ?? ADMIN_SECTIONS[0];
}

export function adminHref(section: string): string {
  return `/dashboard?tab=admin&section=${section}`;
}

/**
 * The open admin section, from `?section=`. Switching uses history.pushState —
 * Next.js keeps useSearchParams in sync, so there's no page reload or server
 * round trip, and Back / Refresh still work.
 */
export function useAdminSection(): [string, (key: string) => void] {
  const params = useSearchParams();
  const section = sectionInfo(params.get("section")).key;
  const go = React.useCallback((key: string) => {
    window.history.pushState(null, "", adminHref(key));
    window.scrollTo({ top: 0 });
  }, []);
  return [section, go];
}
