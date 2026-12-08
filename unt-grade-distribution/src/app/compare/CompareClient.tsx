"use client";

import React, { useCallback, useEffect, useState } from "react";
import { aggregateGrades, calculateGPA, toChartData, toGradeData, type ChartDataPoint } from "@/lib/grades";
import GradeChart from "@/components/GradeChart";
import { useDebounce } from "@/hooks/useDebounce";
import type { SearchResult } from "@/lib/types";
import {
  fetchManifest,
  fromInstructorSlug,
  loadCourseByCode,
  loadInstructorSections,
  searchManifest,
  type EncryptedCourse,
} from "@/lib/encryptedData";

type CompareType = "course" | "instructor";
type CourseSuggestion = SearchResult["courses"][number];
type InstructorSuggestion = SearchResult["instructors"][number];
type Suggestion = CourseSuggestion | InstructorSuggestion;
type Selection = Suggestion | string | null;

type CompareData = {
  label: string;
  chartData: ChartDataPoint[];
  summary: {
    sections: number;
    students: number;
    gpa: number | null;
  };
};

type CompareClientProps = {
  initialType?: string;
  initialA?: string;
};

function isCourseSuggestion(item: Suggestion): item is CourseSuggestion {
  return "prefix" in item && "number" in item;
}

function isInstructorSuggestion(item: Suggestion): item is InstructorSuggestion {
  return !isCourseSuggestion(item);
}

function initialCompareType(value?: string): CompareType {
  return value === "instructor" ? "instructor" : "course";
}

function oppositeType(value: CompareType): CompareType {
  return value === "course" ? "instructor" : "course";
}

function toSectionModels(course: EncryptedCourse) {
  return course.sections.map((section, index) => ({
    id: `${course.prefix}-${course.number}-${section.sectionNumber}-${index}`,
    sectionNumber: section.sectionNumber,
    instructor: section.instructor,
    course: { prefix: course.prefix, number: course.number, title: course.title },
    ...toGradeData(section.grades),
  }));
}

function selectionLabel(type: CompareType, selection: Selection, dataLabel?: string) {
  if (dataLabel) return dataLabel;
  if (!selection) return "";

  if (typeof selection === "string") {
    if (type === "course") {
      const [prefix, number] = selection.split(":");
      return prefix && number ? `${prefix} ${number}` : selection;
    }

    const parsed = fromInstructorSlug(selection);
    return parsed.firstName && parsed.lastName ? `${parsed.firstName} ${parsed.lastName}` : selection;
  }

  if (type === "course" && isCourseSuggestion(selection)) {
    return `${selection.prefix} ${selection.number} — ${selection.title}`;
  }

  if (type === "instructor" && isInstructorSuggestion(selection)) {
    return `${selection.firstName} ${selection.lastName}`;
  }

  return "";
}

async function loadSelectionData(type: CompareType, selection: Selection): Promise<CompareData | null> {
  if (!selection) return null;

  if (type === "course") {
    let prefix = "";
    let number = "";

    if (typeof selection === "string") {
      [prefix, number] = selection.split(":");
    } else if (isCourseSuggestion(selection)) {
      prefix = selection.prefix;
      number = selection.number;
    }

    if (!prefix || !number) return null;
    const course = await loadCourseByCode(prefix, number);
    if (!course) return null;

    const sections = toSectionModels(course);
    const aggregate = aggregateGrades(sections);
    return {
      label: `${course.prefix} ${course.number} — ${course.title}`,
      chartData: toChartData(aggregate),
      summary: {
        sections: sections.length,
        students: aggregate.totalEnroll,
        gpa: calculateGPA(aggregate),
      },
    };
  }

  let firstName = "";
  let lastName = "";

  if (typeof selection === "string") {
    const parsed = fromInstructorSlug(selection);
    firstName = parsed.firstName;
    lastName = parsed.lastName;
  } else if (isInstructorSuggestion(selection)) {
    firstName = selection.firstName;
    lastName = selection.lastName;
  }

  if (!firstName || !lastName) return null;

  const rows = await loadInstructorSections(firstName, lastName);
  if (!rows.length) return null;

  const sections = rows.map((row, index) => ({
    id: `${row.course.prefix}-${row.course.number}-${row.sectionNumber}-${index}`,
    sectionNumber: row.sectionNumber,
    instructor: row.instructor,
    course: row.course,
    ...toGradeData(row.grades),
  }));

  const aggregate = aggregateGrades(sections);
  return {
    label: `${firstName} ${lastName}`,
    chartData: toChartData(aggregate),
    summary: {
      sections: sections.length,
      students: aggregate.totalEnroll,
      gpa: calculateGPA(aggregate),
    },
  };
}

function ComparePanel({
  title,
  kind,
  onKindChange,
  query,
  onQueryChange,
  loadingResults,
  results,
  focused,
  onFocusChange,
  selected,
  data,
  loadingData,
  error,
  dataError,
  onSelect,
  onClear,
}: {
  title: string;
  kind: CompareType;
  onKindChange: (kind: CompareType) => void;
  query: string;
  onQueryChange: (query: string) => void;
  loadingResults: boolean;
  results: Suggestion[];
  focused: boolean;
  onFocusChange: (focused: boolean) => void;
  selected: Selection;
  data: CompareData | null;
  loadingData: boolean;
  error: string | null;
  dataError: string | null;
  onSelect: (item: Suggestion) => void;
  onClear: () => void;
}) {
  const hasQuery = query.trim().length >= 2;
  const open = focused && hasQuery && (loadingResults || results.length > 0 || !!error);

  return (
    <section className="rounded-[28px] border p-5 border-ui-border bg-ui-surface md:p-6">
      <div className="mb-5 flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.28em] text-ui-muted">{title}</p>
          <h2 className="mt-1 text-2xl font-bold text-ui-text">
            Compare {kind === "course" ? "courses" : "professors"}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClear}
          className="rounded-full border px-3 py-1.5 text-sm font-semibold transition hover:border-ui-accent hover:text-ui-accent border-ui-border text-ui-text hover:bg-ui-raised"
        >
          Clear
        </button>
      </div>

      <div className="mb-4">
        <div className="relative grid h-12 grid-cols-2 rounded-full border p-1 text-sm shadow-sm border-ui-border bg-ui-raised">
          <span
            className={`absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-full shadow-md transition-transform duration-300 ease-out bg-ui-forest ${
              kind === "instructor" ? "translate-x-full" : "translate-x-0"
            }`}
            aria-hidden="true"
          />
          {(["course", "instructor"] as CompareType[]).map((value) => (
            <button
              key={value}
              aria-pressed={kind === value}
              type="button"
              onClick={() => onKindChange(value)}
              className={`relative z-10 flex items-center justify-center rounded-full px-4 font-semibold transition-colors duration-300 ${
                kind === value
                  ? "text-ui-on-accent"
                  : "text-ui-text hover:text-ui-accent"
              }`}
            >
              {value === "course" ? "Courses" : "Professors"}
            </button>
          ))}
        </div>
      </div>

      <div className="relative mb-4">
        <input
          type="text"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          onFocus={() => onFocusChange(true)}
          onBlur={() => onFocusChange(false)}
          aria-label={`${title} search`}
          placeholder={`Search ${kind === "course" ? "course code or title" : "professor name"}`}
          className="w-full rounded-2xl border px-4 py-3 pr-11 outline-none ring-0 transition focus:ring-2 border-ui-border bg-ui-surface text-ui-text placeholder:text-ui-muted focus:border-ui-accent focus:ring-ui-accent/30"
        />
        <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center justify-center">
          {loadingResults ? (
            <svg className="h-4 w-4 animate-spin text-ui-muted" viewBox="0 0 24 24" fill="none">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
            </svg>
          ) : (
            <span className="text-xs font-semibold uppercase tracking-[0.2em] text-ui-muted">
              {kind === "course" ? "CRS" : "PROF"}
            </span>
          )}
        </div>

        {open && (
          <div className="absolute z-20 mt-2 max-h-72 w-full overflow-auto rounded-2xl border border-ui-border bg-ui-surface">
            {error ? (
              <div className="px-4 py-3 text-sm text-red-600 dark:text-red-300">{error}</div>
            ) : results.length === 0 ? (
              <div className="px-4 py-3 text-sm text-ui-muted">No results found.</div>
            ) : (
              results.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => onSelect(item)}
                  className="flex w-full items-center gap-3 border-b px-4 py-3 text-left transition last:border-b-0 border-ui-border hover:bg-ui-raised"
                >
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold bg-ui-selected text-ui-accent">
                    {kind === "course"
                      ? isCourseSuggestion(item)
                        ? item.prefix
                        : "CR"
                      : isInstructorSuggestion(item)
                        ? item.lastName.slice(0, 1)
                        : "PR"}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-ui-text">
                      {kind === "course" && isCourseSuggestion(item)
                        ? `${item.prefix} ${item.number}`
                        : kind === "instructor" && isInstructorSuggestion(item)
                          ? `${item.lastName}, ${item.firstName}`
                          : "Result"}
                    </span>
                    <span className="block truncate text-sm text-ui-muted">
                      {kind === "course" && isCourseSuggestion(item)
                        ? item.title
                        : kind === "instructor" && isInstructorSuggestion(item)
                          ? "Professor"
                          : ""}
                    </span>
                  </span>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      <div className="mb-4 min-h-12 rounded-2xl border border-dashed px-4 py-3 border-ui-border bg-ui-raised">
        {selected ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-[0.2em] bg-ui-forest text-ui-on-accent">
              Selected
            </span>
            <span className="font-semibold text-ui-text">
              {selectionLabel(kind, selected, data?.label)}
            </span>
          </div>
        ) : (
          <p className="text-sm text-ui-muted">
            Pick a {kind === "course" ? "course" : "professor"} to load the distribution.
          </p>
        )}
      </div>

      <div className="rounded-3xl border p-4 border-ui-border bg-ui-surface">
        {loadingData ? (
          <div className="animate-pulse space-y-4">
            <div className="h-5 w-44 rounded-full bg-ui-raised" />
            <div className="h-[260px] rounded-2xl bg-ui-raised" />
          </div>
        ) : data ? (
          <>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold text-ui-text">{data.label}</h3>
                <p className="text-sm text-ui-muted">
                  {data.summary.sections} sections · {data.summary.students.toLocaleString()} students · GPA {data.summary.gpa === null ? "N/A" : data.summary.gpa.toFixed(2)}
                </p>
              </div>
            </div>
            <GradeChart data={data.chartData} height={280} mode="percentage" />
          </>
        ) : selected && dataError ? (
          <div
            role="alert"
            className="flex min-h-[280px] items-center justify-center rounded-2xl border border-dashed px-4 text-center text-sm text-red-600 border-ui-border bg-ui-raised dark:text-red-300"
          >
            {dataError}
          </div>
        ) : (
          <div className="flex min-h-[280px] items-center justify-center rounded-2xl border border-dashed text-center border-ui-border bg-ui-raised">
            <div>
              <p className="text-lg font-semibold text-ui-text">No comparison loaded</p>
              <p className="mt-1 text-sm text-ui-muted">
                Search and select a {kind === "course" ? "course" : "professor"} above.
              </p>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

const NO_SUGGESTIONS: Suggestion[] = [];

function useCompareSide(initialKind: CompareType, initialSelection: Selection) {
  const [kind, setKind] = useState<CompareType>(initialKind);
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const [selected, setSelected] = useState<Selection>(initialSelection);
  const [search, setSearch] = useState<{ kind: CompareType; query: string; results: Suggestion[]; error: string | null } | null>(null);
  const [loaded, setLoaded] = useState<{ kind: CompareType; selected: Selection; data: CompareData | null; error: string | null } | null>(null);
  const debouncedQuery = useDebounce(query, 200);

  const searchQuery = debouncedQuery.trim();
  const searching = searchQuery.length >= 2;
  const sameKindSearch = searching && search?.kind === kind ? search : null;
  const currentSearch = sameKindSearch?.query === searchQuery ? sameKindSearch : null;
  const results = (currentSearch ?? (sameKindSearch?.error ? null : sameKindSearch))?.results ?? NO_SUGGESTIONS;
  const loadingResults = searching && !currentSearch;
  const error = currentSearch?.error ?? null;

  const currentLoad = selected && loaded?.kind === kind && loaded.selected === selected ? loaded : null;
  const data = currentLoad?.data ?? null;
  const loadingData = Boolean(selected) && !currentLoad;
  const dataError = currentLoad?.error ?? null;

  const clear = useCallback(() => {
    setQuery("");
    setFocused(false);
    setSelected(null);
    setLoaded(null);
  }, []);

  const onKindChange = useCallback(
    (nextKind: CompareType) => {
      if (nextKind === kind) return;
      setKind(nextKind);
      clear();
    },
    [clear, kind]
  );

  const onSelect = useCallback((item: Suggestion) => {
    const normalizedQuery = debouncedQuery.trim().toLowerCase().replace(/\s+/g, " ");
    const isCourse = isCourseSuggestion(item);
    void fetch("/api/search-log", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rawQuery: isCourse ? debouncedQuery : undefined,
        normalizedQuery: isCourse ? normalizedQuery : undefined,
        searchKind: isCourse ? "course" : "instructor",
        source: "compare",
        coursePrefix: isCourse ? item.prefix : undefined,
        courseNumber: isCourse ? item.number : undefined,
        courseTitle: isCourse ? item.title : undefined,
        resultCountCourses: kind === "course" ? results.length : 0,
        resultCountInstructors: kind === "instructor" ? results.length : 0,
      }),
      keepalive: true,
    });

    setSelected(item);
    setQuery("");
    setFocused(false);
  }, [debouncedQuery, kind, results]);

  useEffect(() => {
    if (!searching) return;
    let active = true;

    searchManifest(searchQuery)
      .then((result) => {
        if (active) setSearch({ kind, query: searchQuery, results: kind === "course" ? result.courses : result.instructors, error: null });
      })
      .catch((cause: unknown) => {
        if (active) setSearch({ kind, query: searchQuery, results: [], error: cause instanceof Error ? cause.message : "Failed to search compare options" });
      });

    return () => {
      active = false;
    };
  }, [kind, searchQuery, searching]);

  useEffect(() => {
    if (!selected) return;
    let active = true;

    loadSelectionData(kind, selected)
      .then((nextData) => {
        if (active) setLoaded({ kind, selected, data: nextData, error: nextData ? null : "That selection could not be loaded." });
      })
      .catch((cause: unknown) => {
        if (active) setLoaded({ kind, selected, data: null, error: cause instanceof Error ? cause.message : "Failed to load comparison data" });
      });

    return () => {
      active = false;
    };
  }, [kind, selected]);

  return {
    kind,
    onKindChange,
    query,
    setQuery,
    focused,
    setFocused,
    selected,
    data,
    loadingResults,
    loadingData,
    results,
    error,
    dataError,
    onSelect,
    clear,
  };
}

export default function CompareClient({ initialType, initialA }: CompareClientProps) {
  useEffect(() => {
    void fetchManifest().catch(() => undefined);
  }, []);

  const leftType = initialCompareType(initialType);
  const rightType = oppositeType(leftType);
  const initialSelection = initialA?.trim() ? initialA.trim() : null;

  const left = useCompareSide(leftType, initialSelection);
  const right = useCompareSide(rightType, null);

  return (
    <main className="compare-page relative min-h-[calc(100dvh-4rem-1px)] overflow-hidden px-4 py-8 md:px-6 lg:px-8">
      <div className="compare-decoration pointer-events-none absolute inset-0 opacity-60 dark:opacity-80">
        <div className="absolute left-[-10%] top-[-8%] h-72 w-72 rounded-full bg-green-400/15 blur-3xl" />
        <div className="absolute right-[-8%] top-[18%] h-80 w-80 rounded-full bg-jungle-gold/10 blur-3xl" />
        <div className="absolute bottom-[-12%] left-[20%] h-96 w-96 rounded-full bg-primary/10 blur-3xl" />
      </div>

      <div className="relative mx-auto flex w-full max-w-7xl flex-col gap-8">
        <header className="mx-auto flex max-w-4xl flex-col items-center text-center">
          <h1 className="text-4xl font-black tracking-tight text-ui-text sm:text-5xl lg:text-6xl">
            Compare anything in one place.
          </h1>
          <p className="mt-4 max-w-2xl text-base text-ui-muted sm:text-lg">
            Put courses and professors side by side. Switch either panel to what you want to inspect.
          </p>
        </header>

        <div className="grid items-start gap-6 lg:grid-cols-[1fr_auto_1fr]">
          <ComparePanel
            title="Left side"
            kind={left.kind}
            onKindChange={left.onKindChange}
            query={left.query}
            onQueryChange={left.setQuery}
            loadingResults={left.loadingResults}
            results={left.results}
            focused={left.focused}
            onFocusChange={left.setFocused}
            selected={left.selected}
            data={left.data}
            loadingData={left.loadingData}
            error={left.error}
            dataError={left.dataError}
            onSelect={left.onSelect}
            onClear={left.clear}
          />

          <div className="flex items-center justify-center lg:min-h-full">
            <div className="flex h-16 w-16 items-center justify-center rounded-full border text-lg font-black border-ui-border bg-ui-surface text-ui-accent">
              VS
            </div>
          </div>

          <ComparePanel
            title="Right side"
            kind={right.kind}
            onKindChange={right.onKindChange}
            query={right.query}
            onQueryChange={right.setQuery}
            loadingResults={right.loadingResults}
            results={right.results}
            focused={right.focused}
            onFocusChange={right.setFocused}
            selected={right.selected}
            data={right.data}
            loadingData={right.loadingData}
            error={right.error}
            dataError={right.dataError}
            onSelect={right.onSelect}
            onClear={right.clear}
          />
        </div>

        <div className="mx-auto max-w-4xl rounded-3xl border px-5 py-4 text-sm backdrop-blur border-ui-border bg-ui-surface text-ui-muted">
          Start with a course or professor on either side, then switch panels independently if you want a mixed comparison.
        </div>
      </div>
    </main>
  );
}
