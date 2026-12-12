export type ManifestEntry = {
  id: string;
  tokens: string[];
  preview: { prefix: string; number: string; title: string };
};

type ParsedInstructor = {
  firstName: string;
  lastName: string;
  fullName: string;
  shortName: string | null;
  key: string;
};

type IndexedManifestEntry = {
  entry: ManifestEntry;
  courseCode: string;
  compactCourseCode: string;
  title: string;
  courseKey: string;
  instructors: ParsedInstructor[];
};

function normalizeWhitespace(value: string) {
  return value.normalize("NFKC").trim().replace(/\s+/g, " ");
}

export function normalizeText(value: string) {
  return normalizeWhitespace(value).toLowerCase();
}

export function compactCourseCode(value: string) {
  return normalizeText(value).replace(/\s+/g, "");
}

export function instructorKey(firstName: string, lastName: string) {
  const normalizedFirstName = normalizeText(firstName);
  const normalizedLastName = normalizeText(lastName);
  if (!normalizedFirstName || !normalizedLastName) return null;
  return `${normalizedLastName},${normalizedFirstName}`;
}

function parseInstructorToken(token: unknown): ParsedInstructor | null {
  if (typeof token !== "string") return null;

  const commaIndex = token.indexOf(",");
  if (commaIndex <= 0 || commaIndex === token.length - 1) return null;

  const lastName = normalizeWhitespace(token.slice(0, commaIndex));
  const firstName = normalizeWhitespace(token.slice(commaIndex + 1));
  const normalizedFirstName = normalizeText(firstName);
  const normalizedLastName = normalizeText(lastName);
  if (!normalizedFirstName || !normalizedLastName) return null;

  const space = normalizedFirstName.indexOf(" ");
  return {
    firstName,
    lastName,
    fullName: `${normalizedFirstName} ${normalizedLastName}`,
    shortName: space < 0 ? null : `${normalizedFirstName.slice(0, space)} ${normalizedLastName}`,
    key: `${normalizedLastName},${normalizedFirstName}`,
  };
}

function instructorTokens(entry: ManifestEntry) {
  return Array.isArray(entry.tokens) ? entry.tokens.slice(2) : [];
}

const manifestIndexCache = new WeakMap<ManifestEntry[], IndexedManifestEntry[]>();

function indexedManifest(manifest: ManifestEntry[]) {
  const cached = manifestIndexCache.get(manifest);
  if (cached) return cached;

  const index = manifest.map((entry) => {
    const courseCode = `${entry.preview.prefix} ${entry.preview.number}`;
    const title = normalizeText(entry.preview.title);
    return {
      entry,
      courseCode: normalizeText(courseCode),
      compactCourseCode: compactCourseCode(courseCode),
      title,
      courseKey: `${normalizeText(entry.preview.prefix)}|${normalizeText(entry.preview.number)}|${title}`,
      instructors: instructorTokens(entry)
        .map(parseInstructorToken)
        .filter((instructor): instructor is ParsedInstructor => instructor !== null),
    };
  });
  manifestIndexCache.set(manifest, index);
  return index;
}

export function toInstructorSlug(firstName: string, lastName: string) {
  return encodeURIComponent(`${lastName},${firstName}`);
}

export function fromInstructorSlug(slug: string) {
  try {
    const instructor = parseInstructorToken(decodeURIComponent(slug));
    return instructor
      ? { firstName: instructor.firstName, lastName: instructor.lastName }
      : { firstName: "", lastName: "" };
  } catch {
    return { firstName: "", lastName: "" };
  }
}

export function findInstructorEntries(manifest: ManifestEntry[], firstName: string, lastName: string) {
  const targetKey = instructorKey(firstName, lastName);
  if (!targetKey) return [];

  return indexedManifest(manifest)
    .filter(({ instructors }) => instructors.some((instructor) => instructor.key === targetKey))
    .map(({ entry }) => entry);
}

export function listInstructors(manifest: ManifestEntry[]) {
  const instructors = new Map<string, { firstName: string; lastName: string }>();
  for (const { instructors: entryInstructors } of indexedManifest(manifest)) {
    for (const { key, firstName, lastName } of entryInstructors) {
      if (!instructors.has(key)) instructors.set(key, { firstName, lastName });
    }
  }
  return [...instructors.values()];
}

export function searchManifestEntries(manifest: ManifestEntry[], q: string) {
  const query = normalizeText(q);
  if (query.length < 2) return { courses: [], instructors: [] as Array<{ id: string; firstName: string; lastName: string }> };

  const compactQuery = compactCourseCode(query);
  const instructorQuery = query.replace(/\s*,\s*/g, ",");

  const courseHits = new Map<string, { score: number; prefix: string; number: string; title: string }>();
  const instructorMap = new Map<string, { score: number; id: string; firstName: string; lastName: string }>();

  for (const indexedEntry of indexedManifest(manifest)) {
    const { entry, courseCode, compactCourseCode: compactCourse, courseKey, instructors, title } = indexedEntry;

    let courseScore = -1;
    if (compactCourse === compactQuery) {
      courseScore = 120;
    } else if (compactCourse.startsWith(compactQuery)) {
      courseScore = 100;
    } else if (courseCode.includes(query) || compactCourse.includes(compactQuery)) {
      courseScore = 80;
    } else if (title.includes(query)) {
      courseScore = title.startsWith(query) ? 70 : 50;
    }

    if (courseScore >= 0) {
      const existing = courseHits.get(courseKey);
      if (!existing || existing.score < courseScore) {
        courseHits.set(courseKey, {
          score: courseScore,
          prefix: entry.preview.prefix,
          number: entry.preview.number,
          title: entry.preview.title,
        });
      }
    }

    for (const instructor of instructors) {
      const { fullName, shortName, key } = instructor;
      let score: number;
      if (fullName === query || shortName === query) score = 120;
      else if (key.includes(instructorQuery)) score = key.startsWith(instructorQuery) ? 100 : 90;
      else if (fullName.startsWith(query) || shortName?.startsWith(query)) score = 100;
      else continue;

      const existing = instructorMap.get(key);
      if (!existing || existing.score < score) {
        instructorMap.set(key, {
          score,
          id: toInstructorSlug(instructor.firstName, instructor.lastName),
          firstName: instructor.firstName,
          lastName: instructor.lastName,
        });
      }
    }
  }

  const sortedCourses = Array.from(courseHits.values()).sort(
    (a, b) => b.score - a.score || a.prefix.localeCompare(b.prefix) || a.number.localeCompare(b.number)
  );
  const instructors = Array.from(instructorMap.values())
    .sort((a, b) => b.score - a.score || a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName))
    .slice(0, 8)
    .map(({ id, firstName, lastName }) => ({ id, firstName, lastName }));

  const courses = sortedCourses.slice(0, 8).map((course, idx) => ({
    id: idx + 1,
    prefix: course.prefix,
    number: course.number,
    title: course.title,
  }));

  return { courses, instructors };
}

export type SearchResult = ReturnType<typeof searchManifestEntries>;
