"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useIsCurrentPath } from "@/hooks/useIsCurrentPath";
import { aggregateGrades, calculateGPA, formatCount, toChartData, toGradeData } from "@/lib/grades";
import GpaBadge from "@/components/GpaBadge";
import SectionCard from "@/components/SectionCard";
import LazyChart, { preloadGradeChart } from "@/components/LazyChart";
import { SemesterCheckboxGroup, type SemesterSelection } from "@/components/SemesterControls";
import { loadInstructorSections } from "@/lib/encryptedData";
import { fromInstructorSlug } from "@/lib/manifest";
import { groupBySemester, semesterLabel } from "@/lib/semester";
import { aggregateSpot } from "@/lib/spot";
import SpotRating from "@/components/SpotRating";

type SectionWithCourse = Awaited<ReturnType<typeof loadInstructorSections>>[number];

export default function InstructorClient() {
  const isCurrentPath = useIsCurrentPath();
  const params = useParams<{ id: string }>();
  const slug = params?.id || "";
  const { firstName, lastName } = useMemo(() => fromInstructorSlug(slug), [slug]);

  const [sections, setSections] = useState<SectionWithCourse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [distributionSemesters, setDistributionSemesters] = useState<SemesterSelection>("all");
  const [sectionSemesters, setSectionSemesters] = useState<SemesterSelection>("all");

  useEffect(() => {
    if (!firstName || !lastName) {
      queueMicrotask(() => setLoading(false));
      return;
    }
    let mounted = true;
    preloadGradeChart();
    queueMicrotask(() => {
      if (!mounted) return;
      setLoading(true);
      setError(null);
    });

    loadInstructorSections(firstName, lastName)
      .then((data) => {
        if (!mounted) return;
        setSections(data);
      })
      .catch((e: unknown) => {
        if (!mounted) return;
        setError(e instanceof Error ? e.message : "Failed to decrypt instructor data");
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [firstName, lastName]);

  const normalizedSections = useMemo(
    () =>
      sections.map((s, idx) => ({
        id: `${s.course.prefix}-${s.course.number}-${s.sectionNumber}-${idx}`,
        sectionNumber: s.sectionNumber,
        year: s.year,
        term: s.term,
        instructor: s.instructor,
        course: s.course,
        spot: s.spot ?? null,
        ...toGradeData(s.grades),
      })),
    [sections]
  );

  const overallAggregate = useMemo(() => aggregateGrades(normalizedSections), [normalizedSections]);
  const overallGPA = useMemo(() => calculateGPA(overallAggregate), [overallAggregate]);
  const overallSpot = useMemo(() => aggregateSpot(normalizedSections), [normalizedSections]);
  const semesterGroups = useMemo(() => groupBySemester(normalizedSections), [normalizedSections]);
  const semesterLabels = useMemo(() => semesterGroups.map((group) => group.label), [semesterGroups]);
  const summarySemesterLabels = useMemo(() => [...semesterLabels].reverse(), [semesterLabels]);
  const activeDistributionSemesterLabels = distributionSemesters === "all"
    ? semesterLabels
    : distributionSemesters.filter((label) => semesterLabels.includes(label));
  const distributionSections = useMemo(
    () => distributionSemesters === "all"
      ? normalizedSections
      : normalizedSections.filter((section) => activeDistributionSemesterLabels.includes(semesterLabel(section))),
    [activeDistributionSemesterLabels, distributionSemesters, normalizedSections]
  );
  const distributionAggregate = useMemo(() => aggregateGrades(distributionSections), [distributionSections]);
  const distributionGPA = useMemo(() => calculateGPA(distributionAggregate), [distributionAggregate]);
  const visibleSemesterLabels = sectionSemesters === "all"
    ? summarySemesterLabels
    : summarySemesterLabels.filter((label) => sectionSemesters.includes(label));
  const visibleSemesterGroups = useMemo(
    () => semesterGroups.filter((group) => visibleSemesterLabels.includes(group.label)),
    [semesterGroups, visibleSemesterLabels]
  );
  const visibleSections = useMemo(
    () => normalizedSections.filter((section) => visibleSemesterLabels.includes(semesterLabel(section))),
    [normalizedSections, visibleSemesterLabels]
  );
  const allCourseCount = useMemo(
    () => new Set(normalizedSections.map((section) => `${section.course.prefix}:${section.course.number}`)).size,
    [normalizedSections]
  );

  const courseGroups = useMemo(() => {
    const map = new Map<string, { course: { prefix: string; number: string; title: string }; sections: typeof normalizedSections }>();
    for (const section of visibleSections) {
      const key = `${section.course.prefix}:${section.course.number}`;
      const existing = map.get(key);
      if (existing) {
        existing.sections.push(section);
      } else {
        map.set(key, {
          course: section.course,
          sections: [section],
        });
      }
    }
    return Array.from(map.values());
  }, [visibleSections]);

  if (loading || !isCurrentPath) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8" aria-busy="true" aria-live="polite">
        <div className="mb-8 animate-pulse space-y-4">
          <div className="h-8 w-1/2 rounded-full bg-ui-raised" />
          <div className="flex gap-4">
            <div className="h-4 w-28 rounded-full bg-ui-raised" />
            <div className="h-4 w-24 rounded-full bg-ui-raised" />
            <div className="h-4 w-36 rounded-full bg-ui-raised" />
          </div>
        </div>
        <div className="mb-10 rounded-xl border p-6 border-ui-border bg-ui-surface">
          <div className="mb-4 h-5 w-72 rounded-full bg-ui-raised" />
          <div className="h-72 rounded-2xl bg-ui-raised" />
        </div>
        <div className="space-y-10">
          {Array.from({ length: 2 }).map((_, groupIndex) => (
            <div key={groupIndex} className="space-y-4">
              <div className="h-5 w-52 rounded-full bg-ui-raised" />
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {Array.from({ length: 3 }).map((__, cardIndex) => (
                  <div
                    key={cardIndex}
                    className="h-40 rounded-2xl border p-4 animate-pulse border-ui-border bg-ui-surface"
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return <div className="mx-auto max-w-6xl px-4 py-8 text-red-600 dark:text-red-300">{error}</div>;
  }

  if (!firstName || !lastName || normalizedSections.length === 0) {
    return <div className="mx-auto max-w-6xl px-4 py-8 text-red-600 dark:text-red-300">Instructor not found</div>;
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="mb-8 grid grid-cols-1 items-start sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-x-4">
        <h1 className="min-w-0 break-words text-2xl font-bold text-ui-text sm:text-3xl">{firstName} {lastName}</h1>
        <div className="order-last mt-4 flex flex-wrap items-start gap-2 sm:order-none sm:mt-0 sm:justify-end">
          <a
            href={`/compare?type=instructor&a=${encodeURIComponent(`${lastName},${firstName}`)}`}
            className="inline-flex items-center whitespace-nowrap rounded-lg border px-3 py-1.5 font-medium transition-all border-ui-border bg-ui-selected text-ui-text hover:border-ui-accent hover:bg-ui-selected"
            title="Compare with another instructor"
          >
            Compare
          </a>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ui-muted sm:col-span-2">
          <span className="flex items-center gap-1.5">Overall GPA: <GpaBadge gpa={overallGPA} /></span>
          <span>{formatCount(normalizedSections.length, "section")}</span>
          <span>{semesterGroups.length} semester{semesterGroups.length !== 1 ? "s" : ""}</span>
          <span>{allCourseCount} course{allCourseCount !== 1 ? "s" : ""} taught</span>
        </div>
        {overallSpot && (
          <div className="sm:col-span-2">
            <SpotRating spot={overallSpot} variant="summary" />
          </div>
        )}
      </div>

      <div className="mb-10 min-w-0 rounded-xl border p-4 border-ui-border bg-ui-surface sm:p-6">
        <div className="mb-4 flex min-w-0 flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-ui-text">Grade Distribution</h2>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-ui-muted">
              <span>{distributionSemesters === "all" ? "All semesters" : `${activeDistributionSemesterLabels.length} selected`}</span>
              <span aria-hidden="true">·</span>
              <span>{distributionSections.length} section{distributionSections.length !== 1 ? "s" : ""}</span>
              <span aria-hidden="true">·</span>
              <span className="flex items-center gap-1.5">GPA: <GpaBadge gpa={distributionGPA} /></span>
            </div>
          </div>
          <div className="shrink-0 self-start">
            <SemesterCheckboxGroup
              id="instructor-distribution-semester"
              labels={semesterLabels}
              value={distributionSemesters}
              onChange={setDistributionSemesters}
            />
          </div>
        </div>
        <LazyChart data={toChartData(distributionAggregate)} height={300} priority />
      </div>

      <div className="mb-10 min-w-0 rounded-xl border p-4 border-ui-border bg-ui-surface sm:p-5">
        <div className="mb-4 flex min-w-0 flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-ui-text">Semester Summary</h2>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-ui-muted">
              Choose the semesters to include in the summary.
            </p>
          </div>
          <div className="shrink-0 self-start text-sm font-medium text-ui-muted">
            {sectionSemesters === "all" ? "All semesters" : `${visibleSemesterLabels.length} selected`}
          </div>
        </div>
        <div className="semester-filter mb-5 rounded-2xl border px-4 py-4 shadow-sm border-ui-border bg-ui-raised sm:px-5">
          <SemesterCheckboxGroup
            id="instructor-summary-semesters"
            labels={summarySemesterLabels}
            value={sectionSemesters}
            onChange={setSectionSemesters}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visibleSemesterGroups.map(({ label, items }) => {
            const semesterAggregate = aggregateGrades(items);
            return (
              <div key={label} className="rounded-2xl border p-4 shadow-sm transition-shadow hover:shadow-md border-ui-border bg-ui-raised">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold uppercase tracking-[0.16em] text-ui-muted">{label}</div>
                    <div className="mt-1 text-2xl font-bold text-ui-text">{items.length}</div>
                    <div className="text-xs text-ui-muted">section{items.length !== 1 ? "s" : ""}</div>
                  </div>
                  <div className="rounded-full px-3 py-1 text-sm font-semibold bg-ui-selected text-ui-accent">
                    GPA {calculateGPA(semesterAggregate)?.toFixed(2) ?? "N/A"}
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-ui-muted">
                  <span>{formatCount(semesterAggregate.totalEnroll, "student")}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <h2 className="mb-4 text-lg font-semibold text-ui-text">Courses in Selected Semesters</h2>
      {courseGroups.map(({ course, sections }) => (
        <div key={`${course.prefix}-${course.number}`} className="mb-10">
          <h3 className="mb-4 flex min-w-0 flex-wrap items-baseline gap-x-2 text-lg font-semibold">
            <Link href={`/course/${course.prefix}/${course.number}`} className="hover:underline text-ui-accent">
              {course.prefix} {course.number}
            </Link>
            <span className="min-w-0 break-words text-ui-muted">— {course.title}</span>
          </h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {sections.map((section) => (
              <SectionCard key={section.id} section={section} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
