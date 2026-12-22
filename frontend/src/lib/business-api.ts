"use client";

import { API_BASE, errorText } from "./api";
import { accessToken } from "@/lib/supabase/client";

/** Business-plan APIs (REST API keys + Team workspaces). All calls authenticate
 * with the signed-in user's Supabase session token. */

export async function sessionToken(): Promise<string | null> {
  return (await accessToken()) ?? null;
}

export async function authFetch(path: string, init?: RequestInit): Promise<Response> {
  const token = await sessionToken();
  return fetch(`${API_BASE}${path}`, {
    ...init,
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
}

export async function detail(res: Response, fallback: string): Promise<string> {
  try {
    return errorText(await res.json()) || fallback;
  } catch {
    return fallback;
  }
}

/* ── Effective plan (own plan, upgraded to Business via team membership) ── */
export interface MePlan {
  plan: string;
  owner: boolean; // true only for a paying owner (not an inherited member)
  admin?: boolean; // email is in the backend ADMIN_EMAILS list (shows the Admin Panel)
  pro_until: string | null;
  /** Optional programs switched on in the Admin Panel. */
  features?: { referrals: boolean; students: boolean; auto_renew: boolean };
}

let planRequest: Promise<MePlan> | null = null;

/** Several parts of a page ask for this at once, so they share one request. It
 *  gives up after 8 seconds (the server may be waking up) and callers fall back. */
export function getMyPlan(): Promise<MePlan> {
  planRequest ??= fetchMyPlan().finally(() => {
    planRequest = null;
  });
  return planRequest;
}

async function fetchMyPlan(): Promise<MePlan> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 8_000);
  try {
    const res = await authFetch("/api/me/plan", { signal: stop.signal });
    if (!res.ok) throw new Error(await detail(res, "Couldn't load your plan."));
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/* ── REST API keys ──────────────────────────────────────────────── */
export interface ApiKey {
  id: string;
  name: string;
  key_prefix: string;
  last_used_at: string | null;
  created_at: string;
}
export interface NewApiKey extends ApiKey {
  key: string; // full secret — returned only once
}

export async function listApiKeys(): Promise<ApiKey[]> {
  const res = await authFetch("/api/keys");
  if (!res.ok) throw new Error(await detail(res, "Couldn't load your API keys."));
  return (await res.json()).keys as ApiKey[];
}

export async function createApiKey(name: string): Promise<NewApiKey> {
  const res = await authFetch("/api/keys", { method: "POST", body: JSON.stringify({ name }) });
  if (!res.ok) throw new Error(await detail(res, "Couldn't create the key."));
  return res.json();
}

export async function revokeApiKey(id: string): Promise<void> {
  const res = await authFetch(`/api/keys/${id}`, { method: "DELETE" });
  if (!res.ok) throw new Error(await detail(res, "Couldn't revoke the key."));
}

/* ── Team workspaces ────────────────────────────────────────────── */
export type TeamRole = "owner" | "admin" | "member";

export interface TeamMember {
  id: string;
  email: string;
  role: TeamRole;
  status: string; // "invited" | "active"
  created_at: string;
}
export interface Team {
  id: string;
  name: string;
  owner_id: string;
  created_at: string;
}
export interface Membership {
  team_id: string;
  team_name: string;
  role: TeamRole | null;
  status: string | null;
}
export interface TeamState {
  /** The team the user can manage (their own if owner, else a team they admin). */
  managed: { team: Team; members: TeamMember[] } | null;
  memberships: Membership[];
  is_owner: boolean;
}

export async function getTeam(): Promise<TeamState> {
  const res = await authFetch("/api/teams/me");
  if (!res.ok) throw new Error(await detail(res, "Couldn't load your team."));
  return res.json();
}

export async function renameTeam(name: string): Promise<void> {
  const res = await authFetch("/api/teams/me", { method: "PATCH", body: JSON.stringify({ name }) });
  if (!res.ok) throw new Error(await detail(res, "Couldn't rename the team."));
}

export async function addMember(email: string, role: TeamRole): Promise<void> {
  const res = await authFetch("/api/teams/members", {
    method: "POST",
    body: JSON.stringify({ email, role }),
  });
  if (!res.ok) throw new Error(await detail(res, "Couldn't add the member."));
}

export async function setMemberRole(id: string, role: TeamRole): Promise<void> {
  const res = await authFetch(`/api/teams/members/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ role }),
  });
  if (!res.ok) throw new Error(await detail(res, "Couldn't update the role."));
}

export async function removeMember(id: string): Promise<void> {
  const res = await authFetch(`/api/teams/members/${id}`, { method: "DELETE" });
  if (!res.ok) throw new Error(await detail(res, "Couldn't remove the member."));
}

/* ── Shared team files ──────────────────────────────────────────── */
export interface TeamFile {
  id: string;
  filename: string;
  size: number;
  type: string | null;
  tool: string | null;
  storage_path: string | null;
  created_at: string;
  expires_at: string | null;
  user_id: string;
  member_email: string | null;
}

export async function getTeamFiles(): Promise<{ team_id: string | null; files: TeamFile[] }> {
  const res = await authFetch("/api/teams/files");
  if (!res.ok) throw new Error(await detail(res, "Couldn't load team files."));
  return res.json();
}

/* ── REST API usage analytics ───────────────────────────────────── */
export interface ApiUsage {
  total: number;
  errors: number;
  success_rate: number; // 0..1
  peak_rpm: number;
  peak_rpd: number;
  per_tool: { tool: string; count: number }[];
  per_key: { name: string; count: number }[];
  days: number;
}

export async function getApiUsage(): Promise<ApiUsage> {
  const res = await authFetch("/api/keys/usage");
  if (!res.ok) throw new Error(await detail(res, "Couldn't load API usage."));
  return res.json();
}
