import { gpaColor } from "@/lib/grades";

export default function GpaBadge({ gpa }: { gpa: number | null }) {
  const colorClass = gpaColor(gpa);
  const displayValue = gpa !== null ? gpa.toFixed(2) : "N/A";

  return (
    <span className="gpa-badge group relative inline-flex" tabIndex={0} aria-label={`Average GPA: ${displayValue}`}>
      <span className={`gpa-value inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${colorClass}`}>
        {displayValue}
      </span>
      <span
        role="tooltip"
        className="pointer-events-none absolute left-1/2 top-full z-20 mt-1 hidden -translate-x-1/2 whitespace-nowrap rounded px-2 py-1 text-xs font-medium shadow-lg group-hover:block group-focus:block bg-ui-raised text-ui-text"
      >
        Average GPA
      </span>
    </span>
  );
}
