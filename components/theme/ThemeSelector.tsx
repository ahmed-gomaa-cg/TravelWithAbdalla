"use client";

import { useSyncExternalStore } from "react";
import type { ThemePreference } from "@/lib/theme/preference";
import {
  getServerThemePreference,
  getThemePreference,
  setThemePreference,
  subscribeTheme,
} from "@/lib/theme/store";

export type ThemeSelectorProps = {
  label: string;
  system: string;
  light: string;
  dark: string;
};

function ThemeIcon({ preference }: { preference: ThemePreference }) {
  if (preference === "light") {
    return <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="3.5" />
      <path d="M12 2v2.25M12 19.75V22M2 12h2.25M19.75 12H22M4.93 4.93l1.59 1.59M17.48 17.48l1.59 1.59M19.07 4.93l-1.59 1.59M6.52 17.48l-1.59 1.59" />
    </svg>;
  }

  if (preference === "dark") {
    return <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M20.25 15.1A8.4 8.4 0 0 1 8.9 3.75a8.4 8.4 0 1 0 11.35 11.35Z" />
    </svg>;
  }

  return <svg viewBox="0 0 24 24" aria-hidden="true">
    <rect x="3.25" y="4.25" width="17.5" height="13" rx="1.5" />
    <path d="M1.75 19.75h20.5M9.5 17.25h5" />
  </svg>;
}

export function ThemeSelector({ label, system, light, dark }: ThemeSelectorProps) {
  const preference = useSyncExternalStore(subscribeTheme, getThemePreference, getServerThemePreference);
  const labels: Record<ThemePreference, string> = { system, light, dark };
  const selectedLabel = labels[preference];
  const nextPreference: Record<ThemePreference, ThemePreference> = {
    system: "light",
    light: "dark",
    dark: "system",
  };

  return (
    <button
      type="button"
      className="theme-selector"
      aria-label={`${label}: ${selectedLabel}`}
      onClick={() => setThemePreference(nextPreference[preference])}
    >
      <span className="theme-selector-icon" data-theme-icon={preference} aria-hidden="true">
        <ThemeIcon preference={preference} />
      </span>
    </button>
  );
}
