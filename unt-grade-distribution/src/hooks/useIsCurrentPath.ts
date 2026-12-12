"use client";

import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";

function subscribe(notify: () => void) {
  const target = "navigation" in window && window.navigation instanceof EventTarget ? window.navigation : window;
  const event = target === window ? "popstate" : "currententrychange";
  const onTraversal = (change: Event) => {
    if ("navigationType" in change && change.navigationType !== "traverse") return;
    notify();
  };
  target.addEventListener(event, onTraversal);
  return () => target.removeEventListener(event, onTraversal);
}

export function useIsCurrentPath() {
  const pathname = usePathname();
  return useSyncExternalStore(subscribe, () => window.location.pathname === pathname, () => true);
}
