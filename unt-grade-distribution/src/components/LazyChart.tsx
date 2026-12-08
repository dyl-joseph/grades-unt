"use client";

import { lazy, Suspense, useRef, useState, useEffect } from "react";
import type { ChartDataPoint } from "@/lib/grades";

const loadGradeChart = () => import("./GradeChart");
const GradeChart = lazy(loadGradeChart);

export function preloadGradeChart() {
  void loadGradeChart();
}

interface LazyChartProps {
  data: ChartDataPoint[];
  height?: number;
  mode?: "count" | "percentage";
  priority?: boolean;
}

function ChartFallback({ height }: { height: number }) {
  return (
    <div
      className="flex items-center justify-center rounded-lg bg-ui-selected"
      style={{ height }}
    >
      <div className="h-5 w-5 animate-spin rounded-full border-2 border-ui-border border-t-ui-accent" />
    </div>
  );
}

export default function LazyChart({
  data,
  height = 200,
  mode = "count",
  priority = false,
}: LazyChartProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(priority);

  useEffect(() => {
    const el = ref.current;
    if (!el || visible) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "200px" }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [visible]);

  return (
    <div ref={ref} className="min-w-0 overflow-hidden" style={{ minHeight: height }}>
      {visible ? (
        <Suspense fallback={<ChartFallback height={height} />}>
          <GradeChart data={data} height={height} mode={mode} />
        </Suspense>
      ) : (
        <ChartFallback height={height} />
      )}
    </div>
  );
}
