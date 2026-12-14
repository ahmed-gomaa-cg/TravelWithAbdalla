"use client";

import {
  DEFAULT_THEME_PREFERENCE,
  normalizeThemePreference,
  resolveTheme,
  THEME_STORAGE_KEY,
  type ThemePreference,
} from "./preference";

let preference: ThemePreference = DEFAULT_THEME_PREFERENCE;
let initialized = false;
let media: MediaQueryList | undefined;
let stopListening: (() => void) | undefined;
const listeners = new Set<() => void>();

function systemPrefersDark(): boolean {
  try {
    return Boolean(media?.matches ?? window.matchMedia("(prefers-color-scheme: dark)").matches);
  } catch {
    return false;
  }
}

function applyTheme() {
  document.documentElement.setAttribute("data-theme", resolveTheme(preference, systemPrefersDark()));
}

function publish() {
  applyTheme();
  for (const listener of listeners) listener();
}

function startListening() {
  if (!initialized) {
    try {
      preference = normalizeThemePreference(window.localStorage.getItem(THEME_STORAGE_KEY));
    } catch {
      preference = DEFAULT_THEME_PREFERENCE;
    }
    initialized = true;
  }

  const onSystemChange = () => {
    if (preference === "system") applyTheme();
  };
  let removeMediaListener = () => {};
  try {
    media = window.matchMedia("(prefers-color-scheme: dark)");
    if (typeof media.addEventListener === "function") {
      media.addEventListener("change", onSystemChange);
      removeMediaListener = () => media?.removeEventListener("change", onSystemChange);
    } else {
      media.addListener(onSystemChange);
      removeMediaListener = () => media?.removeListener(onSystemChange);
    }
  } catch {
    // A restricted or unavailable media API must not prevent manual selection.
  }

  const onStorage = (event: StorageEvent) => {
    if (event.key !== THEME_STORAGE_KEY && event.key !== null) return;
    try {
      if (event.storageArea && event.storageArea !== window.localStorage) return;
    } catch {
      // Storage access can be denied even when the browser delivers a storage event.
    }
    preference = normalizeThemePreference(event.key === null ? null : event.newValue);
    publish();
  };
  window.addEventListener("storage", onStorage);
  applyTheme();
  stopListening = () => {
    window.removeEventListener("storage", onStorage);
    try {
      removeMediaListener();
    } catch {
      // Some restricted media implementations also reject listener cleanup.
    }
    media = undefined;
    stopListening = undefined;
  };
}

export function subscribeTheme(listener: () => void): () => void {
  listeners.add(listener);
  if (!stopListening) startListening();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) stopListening?.();
  };
}

export function getThemePreference(): ThemePreference {
  return preference;
}

/** Keep the server and initial hydration render identical, regardless of browser state. */
export function getServerThemePreference(): ThemePreference {
  return DEFAULT_THEME_PREFERENCE;
}

export function setThemePreference(value: unknown): void {
  preference = normalizeThemePreference(value);
  initialized = true;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // The selection still applies in memory when storage is blocked or full.
  }
  publish();
}
