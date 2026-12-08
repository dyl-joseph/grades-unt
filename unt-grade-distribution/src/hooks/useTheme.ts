"use client";

import { useSyncExternalStore } from "react";
import { isDarkTheme, subscribeTheme } from "@/lib/theme";

export function useTheme() {
  const isDark = useSyncExternalStore(subscribeTheme, isDarkTheme, () => false);

  return {
    isDark,
    chartColors: {
      axisStroke: isDark ? "#acb8b1" : "#374151",
      tooltipBg: isDark ? "#212925" : "#ffffff",
      tooltipBorder: isDark ? "#39453f" : "#e5e7eb",
      tooltipText: isDark ? "#edf1ef" : "#111827",
      gridStroke: isDark ? "#39453f" : "#e5e7eb",
    },
  };
}
