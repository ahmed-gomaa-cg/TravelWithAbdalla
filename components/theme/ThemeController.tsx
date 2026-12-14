"use client";

import { useEffect } from "react";
import { subscribeTheme } from "@/lib/theme/store";

/** Keep OS and cross-tab updates active even on pages without a selector. */
export function ThemeController() {
  useEffect(() => subscribeTheme(() => {}), []);
  return null;
}
