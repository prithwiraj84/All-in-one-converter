"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { User } from "@supabase/supabase-js";
import { getClient, hasSession, isSupabaseConfigured } from "@/lib/supabase/client";

type State = { user: User | null; loading: boolean };

const LOADING: State = { user: null, loading: true };
let state = LOADING;
let watching = false;
const listeners = new Set<() => void>();

function set(user: User | null) {
  if (!state.loading && state.user === user) return;
  state = { user, loading: false };
  listeners.forEach((l) => l());
}

/** Starts following the session. Signed-out visitors never load the library. */
function start() {
  if (watching) return;
  if (!isSupabaseConfigured() || !hasSession()) return set(null);
  watching = true;
  getClient()
    .then((supabase) => {
      supabase.auth.getUser().then(({ data }) => set(data.user ?? null), () => set(null));
      supabase.auth.onAuthStateChange((event, session) => {
        // The first event can come from a cookie that getUser() is still checking.
        if (event !== "INITIAL_SESSION" || session) set(session?.user ?? null);
      });
    })
    .catch(() => {
      watching = false; // offline: try again on the next page
      set(null);
    });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** The signed-in user (or null), once that's known. For code outside components. */
export function currentUser(): Promise<User | null> {
  start();
  if (!state.loading) return Promise.resolve(state.user);
  return new Promise((resolve) => {
    const stop = subscribe(() => {
      stop();
      resolve(state.user);
    });
  });
}

/** The signed-in user (or null) and a loading flag, shared by every component. */
export function useUser(): State {
  const current = useSyncExternalStore(subscribe, () => state, () => LOADING);
  useEffect(start, []);
  return current;
}
