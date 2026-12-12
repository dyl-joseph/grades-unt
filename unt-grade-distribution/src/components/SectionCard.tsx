"use client";

import Link from "next/link";
import GpaBadge from "./GpaBadge";
import LazyChart from "./LazyChart";
import { calculateGPA, formatCount, toChartData, type GradeData } from "@/lib/grades";
import ShareButton from "./ShareButton";
import { toInstructorSlug } from "@/lib/encryptedData";
import { semesterLabel } from "@/lib/semester";
import type { SpotSummary } from "@/lib/spot";
import SpotRating from "./SpotRating";

type SectionCardData = GradeData & {
  sectionNumber: string;
  instructor: { firstName: string; lastName: string };
  year?: string | null;
  term?: string | null;
  spot?: SpotSummary | null;
};

interface SectionCardProps {
  section: SectionCardData;
}

export default function SectionCard({
  section,
}: SectionCardProps) {
  const gpa = calculateGPA(section);
  const chartData = toChartData(section);
  const semester = semesterLabel(section);
  const instructorSlug = toInstructorSlug(
    section.instructor.firstName,
    section.instructor.lastName
  );

  return (
    <div className="section-card min-w-0 rounded-xl border p-4 shadow-sm transition-shadow hover:shadow-md border-ui-border bg-ui-surface">
      <div className="mb-3 flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <span className="semester-label max-w-full break-words rounded-full px-2 py-0.5 text-xs font-semibold bg-ui-raised text-ui-text">
              {semester}
            </span>
            <span aria-hidden="true" className="text-ui-muted">·</span>
            <span className="text-sm text-ui-muted">
              Section {section.sectionNumber}
            </span>
            <span aria-hidden="true" className="text-ui-muted">·</span>
            <Link
              href={`/instructor/${instructorSlug}`}
              className="min-w-0 break-words text-sm font-medium text-ui-text hover:text-ui-accent"
            >
              {section.instructor.lastName}, {section.instructor.firstName}
            </Link>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2 self-end sm:self-start">
          <ShareButton url={`/instructor/${instructorSlug}`} compact />
          <GpaBadge gpa={gpa} />
        </div>
      </div>
      <LazyChart data={chartData} height={200} />
      <div className="mt-2 text-right text-xs text-ui-muted">
        {formatCount(section.totalEnroll, "student")}
      </div>
      {section.spot && <SpotRating spot={section.spot} />}
    </div>
  );
}
