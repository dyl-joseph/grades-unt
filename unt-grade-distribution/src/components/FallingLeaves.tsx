"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { THEME_TRANSITION_MS } from "@/lib/theme";
import { HOME_STAR_COUNT, STARFIELD_HEIGHT, STARFIELD_WIDTH, stars } from "./Starfield";

const STAR_TO_LEAF_MS = 1400;
const LEAF_TO_STAR_MS = 1400;
const STAR_FADE_MS = 1600;

type Phase = "leaf" | "fromStar" | "toStar";

interface Leaf {
  x: number;
  y: number;
  size: number;
  rotation: number;
  rotSpeed: number;
  rotAccel: number;
  fallSpeed: number;
  swayPhase: number;
  swayAmp: number;
  swaySpeed: number;
  driftX: number;
  alpha: number;
  color: string;
  shape: number;
  phase: Phase;
  phaseStart: number;
  starRadius: number;
  starAlpha: number;
}

const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

/** White on the dark page, the leaf's own color on the light page, blended in between. */
function dotColor(leafColor: string, towardLeaf: number) {
  const [r, g, b] = (leafColor.match(/\d+/g) ?? ["255", "255", "255"]).map(Number);
  const mix = (channel: number) => Math.round(255 + (channel - 255) * towardLeaf);
  return `rgb(${mix(r)}, ${mix(g)}, ${mix(b)})`;
}

const LEAF_COLORS = [
  "rgb(139, 90, 43)",
  "rgb(180, 130, 70)",
  "rgb(200, 80, 30)",
  "rgb(190, 50, 20)",
  "rgb(170, 55, 25)",
  "rgb(210, 150, 40)",
  "rgb(165, 42, 42)",
  "rgb(220, 120, 30)",
  "rgb(150, 100, 45)",
  "rgb(185, 85, 40)",
];

function drawLeafShape(ctx: CanvasRenderingContext2D, size: number, shape: number) {
  const s = size;
  ctx.beginPath();
  if (shape === 0) {
    ctx.ellipse(0, 0, s * 0.55, s * 0.25, 0, 0, Math.PI * 2);
  } else if (shape === 1) {
    ctx.moveTo(-s * 0.5, 0);
    ctx.quadraticCurveTo(0, -s * 0.35, s * 0.5, 0);
    ctx.quadraticCurveTo(0, s * 0.35, -s * 0.5, 0);
  } else {
    ctx.moveTo(-s * 0.45, 0);
    ctx.bezierCurveTo(-s * 0.2, -s * 0.4, s * 0.2, -s * 0.3, s * 0.45, 0);
    ctx.bezierCurveTo(s * 0.2, s * 0.3, -s * 0.2, s * 0.4, -s * 0.45, 0);
  }
  ctx.closePath();
}

export default function FallingLeaves() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pathname = usePathname();
  const isHome = pathname === "/";

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animationId = 0;
    let leaves: Leaf[] = [];
    let w = 0;
    let h = 0;
    const root = document.documentElement;
    let dark = root.classList.contains("dark");
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    function resize() {
      const oldWidth = w;
      const width = window.innerWidth;
      const height = window.innerHeight;
      // Phones change the viewport height whenever the address bar slides in or
      // out while scrolling. Resizing a canvas wipes it and stretches it for a
      // frame, so the canvas only grows to the tallest height seen and stays
      // pinned to the top; it is rebuilt only when the width really changes.
      if (width === oldWidth && height <= h) return;
      w = width;
      h = width === oldWidth ? Math.max(h, height) : height;
      canvas!.width = w;
      canvas!.height = h;
      canvas!.style.width = `${w}px`;
      canvas!.style.height = `${h}px`;
      if (dark) {
        leaves = leaves.filter((leaf) => leaf.phase === "toStar");
        return;
      }
      if (oldWidth === 0 || leaves.length === 0) {
        generateLeaves();
        return;
      }
      if (w !== oldWidth) {
        for (const leaf of leaves) leaf.x *= w / oldWidth;
      }
      const target = leafCount();
      while (leaves.length > target) leaves.pop();
      while (leaves.length < target) leaves.push(makeLeaf(true));
    }

    function leafCount() {
      const area = w * h;
      const density = isHome ? 35000 : 50000;
      const maxLeaves = isHome ? 75 : 25;
      return Math.min(Math.floor(area / density), maxLeaves);
    }

    function screenStars() {
      const viewHeight = window.innerHeight;
      const scale = Math.max(w / STARFIELD_WIDTH, viewHeight / STARFIELD_HEIGHT);
      const offsetX = (w - STARFIELD_WIDTH * scale) / 2;
      const offsetY = (viewHeight - STARFIELD_HEIGHT * scale) / 2;
      const visible = isHome ? stars.slice(0, HOME_STAR_COUNT) : stars;
      return visible
        .map((star) => ({
          x: offsetX + star.x * scale,
          y: offsetY + star.y * scale,
          radius: Math.max(0.8, star.radius * scale),
          alpha: star.opacity,
        }))
        .filter((star) => star.x >= 0 && star.x <= w && star.y >= 0 && star.y <= viewHeight);
    }

    function starsToLeaves(now: number) {
      const settling = leaves.filter((leaf) => leaf.phase === "toStar");
      const pool = screenStars();
      const fresh: Leaf[] = [];
      for (let i = settling.length; i < leafCount() && pool.length > 0; i++) {
        const star = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
        const leaf = makeLeaf(false);
        leaf.x = star.x;
        leaf.y = star.y;
        leaf.starRadius = star.radius;
        leaf.starAlpha = star.alpha;
        fresh.push(leaf);
      }
      leaves = [...settling, ...fresh];
      for (const leaf of leaves) {
        leaf.phase = "fromStar";
        leaf.phaseStart = now;
      }
    }

    function leavesToStars(now: number) {
      for (const leaf of leaves) {
        leaf.phase = "toStar";
        leaf.phaseStart = now;
      }
    }

    function leafAmount(l: Leaf, now: number) {
      if (l.phase === "fromStar") return easeInOut(clamp01((now - l.phaseStart) / STAR_TO_LEAF_MS));
      if (l.phase === "toStar") return 1 - easeInOut(clamp01((now - l.phaseStart) / LEAF_TO_STAR_MS));
      return 1;
    }

    function start() {
      if (!animationId) animationId = requestAnimationFrame(draw);
    }

    function onThemeChange() {
      const nextDark = root.classList.contains("dark");
      if (nextDark === dark) return;
      dark = nextDark;
      if (reduceMotion.matches) {
        resize();
        return;
      }
      const now = performance.now();
      if (dark) leavesToStars(now);
      else starsToLeaves(now);
      start();
    }

    function makeLeaf(startAtTop: boolean): Leaf {
      const sizeScale = isHome ? 1 : 0.82;
      const alphaScale = isHome ? 1 : 0.45;
      const size = (Math.random() * 8 + 6) * sizeScale;
      const colorPool = isHome
        ? LEAF_COLORS
        : [
            "rgb(125, 96, 66)",
            "rgb(145, 112, 78)",
            "rgb(160, 98, 58)",
            "rgb(148, 84, 58)",
            "rgb(152, 118, 70)",
          ];
      return {
        x: Math.random() * w,
        y: startAtTop ? -size - Math.random() * h * 0.3 : Math.random() * h,
        size,
        rotation: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 0.008,
        rotAccel: (Math.random() - 0.5) * 0.0003,
        fallSpeed: Math.random() * 0.3 + 0.15,
        swayPhase: Math.random() * Math.PI * 2,
        swayAmp: Math.random() * 0.4 + 0.15,
        swaySpeed: Math.random() * 0.005 + 0.002,
        driftX: (Math.random() - 0.4) * 0.15,
        alpha: (Math.random() * 0.25 + 0.15) * alphaScale,
        color: colorPool[Math.floor(Math.random() * colorPool.length)],
        shape: Math.floor(Math.random() * 3),
        phase: "leaf",
        phaseStart: 0,
        starRadius: 1,
        starAlpha: 0.8,
      };
    }

    function generateLeaves() {
      leaves = Array.from({ length: leafCount() }, () => makeLeaf(false));
    }

    function draw(time: number) {
      ctx!.clearRect(0, 0, w, h);

      for (let i = 0; i < leaves.length; i++) {
        const l = leaves[i];
        if (l.phase === "fromStar" && time - l.phaseStart >= STAR_TO_LEAF_MS) l.phase = "leaf";
        const amount = leafAmount(l, time);

        const motion = amount * amount;
        const speedMod = 1 + 0.3 * Math.sin(time * 0.0007 + l.swayPhase);
        l.y += l.fallSpeed * speedMod * motion;
        l.x += (Math.sin(time * l.swaySpeed + l.swayPhase) * l.swayAmp + l.driftX) * motion;
        l.rotSpeed += l.rotAccel;
        l.rotSpeed = Math.max(-0.025, Math.min(0.025, l.rotSpeed));
        l.rotation += l.rotSpeed * motion;

        if (l.y > h + l.size * 2) {
          leaves[i] = makeLeaf(true);
          leaves[i].y = -leaves[i].size;
          continue;
        }

        let starAlpha = l.starAlpha;
        if (l.phase === "toStar") {
          const fade = clamp01((time - l.phaseStart - LEAF_TO_STAR_MS) / STAR_FADE_MS);
          starAlpha *= 1 - fade;
        }

        if (amount < 1 && starAlpha > 0) {
          const colorProgress = clamp01((time - l.phaseStart) / THEME_TRANSITION_MS);
          const lightPage = l.phase === "toStar" ? 1 - colorProgress : colorProgress;
          ctx!.globalAlpha = starAlpha * (1 - amount);
          ctx!.beginPath();
          ctx!.arc(l.x, l.y, l.starRadius, 0, Math.PI * 2);
          ctx!.fillStyle = dotColor(l.color, lightPage);
          ctx!.fill();
        }
        if (amount <= 0) continue;

        ctx!.save();
        ctx!.translate(l.x, l.y);
        ctx!.rotate(l.rotation);
        ctx!.scale(amount, amount);
        ctx!.globalAlpha = l.alpha * amount;

        drawLeafShape(ctx!, l.size, l.shape);
        ctx!.fillStyle = l.color;
        ctx!.fill();

        ctx!.beginPath();
        ctx!.moveTo(-l.size * 0.4, 0);
        ctx!.lineTo(l.size * 0.4, 0);
        ctx!.strokeStyle = l.color;
        ctx!.lineWidth = 0.7;
        ctx!.stroke();

        ctx!.restore();
      }

      if (dark) {
        leaves = leaves.filter(
          (l) => l.phase === "toStar" && time - l.phaseStart < LEAF_TO_STAR_MS + STAR_FADE_MS,
        );
        if (leaves.length === 0) {
          ctx!.clearRect(0, 0, w, h);
          animationId = 0;
          return;
        }
      }

      animationId = requestAnimationFrame(draw);
    }

    resize();
    if (!dark) start();
    window.addEventListener("resize", resize);
    const observer = new MutationObserver(onThemeChange);
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });

    return () => {
      cancelAnimationFrame(animationId);
      observer.disconnect();
      window.removeEventListener("resize", resize);
    };
  }, [isHome]);

  if (!isHome) return null;

  return (
    <canvas
      ref={canvasRef}
      className={`pointer-events-none fixed left-0 top-0 z-[1] ${
        isHome ? "opacity-100" : "opacity-45"
      }`}
      aria-hidden="true"
    />
  );
}
