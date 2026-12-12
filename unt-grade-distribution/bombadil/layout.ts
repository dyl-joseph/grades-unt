export function inspectLayout({ document, window }: { document: Document; window: Window } = globalThis) {
  const root = document.documentElement;
  const blocked: string[] = [];
  const clipped: string[] = [];
  const transitioning = root.matches(":active-view-transition");
  const content = transitioning && document.body ? document.body : root;
  const overflow = Math.max(0, content.scrollWidth - root.clientWidth);
  const result = { overflow, blocked, clipped };
  if (transitioning) return result;

  const controls = "a[href], button, input, select, textarea, [role=button]";
  const popup = "[role=listbox], .search-feedback, .compare-page .absolute.overflow-auto";
  const name = (el: Element) => el.getAttribute("aria-label") || el.textContent?.trim().slice(0, 50) || el.tagName;
  for (const el of document.querySelectorAll<HTMLElement>(`${controls}, h1, h2, h3`)) {
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const box = el.getBoundingClientRect();
    if (!box.width || !box.height || box.bottom <= 0 || box.top >= root.clientHeight) continue;
    if (el.closest("nav .course-search")?.parentElement?.getAnimations().length) continue;

    const style = window.getComputedStyle(el);
    const clipsText = !el.matches("input, textarea, select") && (
      (style.overflowX !== "visible" && el.scrollWidth > el.clientWidth + 1) ||
      (style.overflowY !== "visible" && el.scrollHeight > el.clientHeight + 1)
    );
    if (clipsText || box.left < -1 || box.right > root.clientWidth + 1) clipped.push(name(el));

    if (!el.matches(controls) || el.matches(":disabled") || box.top < 0 || box.bottom > root.clientHeight) continue;
    const y = box.top + box.height / 2;
    const menu = el.closest(popup)?.getBoundingClientRect();
    if (menu && (y < menu.top || y > menu.bottom)) continue;
    const hit = document.elementFromPoint(box.left + box.width / 2, y);
    if (!hit || el.contains(hit)) continue;
    if (hit.closest("nav") && !el.closest("nav") && window.scrollY > 0) continue;
    if (hit.closest(".support-widget") && root.scrollHeight > root.clientHeight) continue;
    if (hit.closest(popup) && !menu) continue;
    blocked.push(`${name(el)} covered by ${name(hit)}`);
  }
  return result;
}
