"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { getClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { useUser } from "./use-user";

/**
 * Favourite tools. Saved to the account (profiles.favorite_tools) when signed
 * in — so they follow the user to other devices — and in this browser
 * otherwise. A small shared store keeps every star button in sync.
 */
const KEY = "aio-favorite-tools";
let favorites: string[] = [];
let loadedFor: string | null | undefined; // user id the list was loaded for
const listeners = new Set<() => void>();

function emit(next: string[]) {
  favorites = next;
  listeners.forEach((l) => l());
}

function readLocal(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function writeLocal(list: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* storage blocked */
  }
}

async function saveFavorites(uid: string, list: string[]) {
  try {
    await (await getClient()).from("profiles").update({ favorite_tools: list }).eq("id", uid);
  } catch {
    /* offline: they're still saved in this browser */
  }
}

export function useFavorites() {
  const { user, loading } = useUser();
  const list = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => favorites,
    () => favorites,
  );

  useEffect(() => {
    if (loading) return;
    const uid = user?.id ?? null;
    if (loadedFor === uid) return;
    loadedFor = uid;
    const local = readLocal();
    if (!uid || !isSupabaseConfigured()) {
      emit(local);
      return;
    }
    getClient()
      .then((supabase) => supabase.from("profiles").select("favorite_tools").eq("id", uid).maybeSingle())
      .then(({ data }) => {
        const saved = ((data?.favorite_tools as string[] | null) ?? []).filter(Boolean);
        // Keep stars added before signing in.
        const merged = [...saved, ...local.filter((s) => !saved.includes(s))];
        emit(merged);
        if (merged.length !== saved.length) {
          void saveFavorites(uid, merged);
        }
      });
  }, [user, loading]);

  const toggle = useCallback(
    (slug: string) => {
      const next = favorites.includes(slug) ? favorites.filter((s) => s !== slug) : [slug, ...favorites].slice(0, 24);
      emit(next);
      writeLocal(next);
      if (user && isSupabaseConfigured()) {
        void saveFavorites(user.id, next);
      }
      return next.includes(slug);
    },
    [user],
  );

  return { favorites: list, isFavorite: (slug: string) => list.includes(slug), toggle };
}
