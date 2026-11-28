"use client";

import * as React from "react";
import { DEFAULT_SITE_SETTINGS, type SiteSettings } from "@/lib/site-settings-shared";

const SiteSettingsContext = React.createContext<SiteSettings>(DEFAULT_SITE_SETTINGS);

/** Makes the admin's website settings (loaded once on the server) available to
 *  client components such as the logo and navbar. */
export function SiteSettingsProvider({ value, children }: { value: SiteSettings; children: React.ReactNode }) {
  return <SiteSettingsContext.Provider value={value}>{children}</SiteSettingsContext.Provider>;
}

export function useSiteSettings(): SiteSettings {
  return React.useContext(SiteSettingsContext);
}
