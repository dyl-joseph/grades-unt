export function isSiteOrigin(origin: string, requestOrigin: string) {
  return origin === requestOrigin || origin === "https://untgrades.app" || origin === "https://www.untgrades.app";
}
