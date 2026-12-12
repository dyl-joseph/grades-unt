import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { webcrypto } from "node:crypto";
import test from "node:test";
import type { EncryptedCourse } from "@/lib/encryptedData";
import { GradeData } from "@unt-grades/api";

const dataKey = "fixture-grade-data-key";
const encoder = new TextEncoder();

const fixtureCourses: { id: string; tokens: string[]; course: EncryptedCourse }[] = [
  {
    id: `${"a".repeat(32)}.bin`,
    tokens: ["CSCE 1030", "ADA PROGRAMMING", "Lovelace,Ada"],
    course: {
      prefix: "CSCE",
      number: "1030",
      title: "ADA PROGRAMMING",
      sections: [
        {
          sectionNumber: "001",
          instructor: { firstName: "Ada", lastName: "Lovelace" },
          year: "2025",
          term: "Fall",
          grades: { A: 3, B: 1, C: 0, D: 0, F: 0, P: 0, NP: 0, W: 0, I: 0 },
        },
        {
          sectionNumber: "002",
          instructor: { firstName: "Ada", lastName: "Lovelace" },
          year: "2026",
          term: "Spring",
          grades: { A: 1, B: 3, C: 0, D: 0, F: 0, P: 0, NP: 0, W: 0, I: 0 },
        },
        {
          sectionNumber: "003",
          instructor: { firstName: "Ada", lastName: "Lovelace" },
          year: "2025",
          term: "Summer",
          grades: { A: 0, B: 0, C: 0, D: 0, F: 0, P: 0, NP: 0, W: 0, I: 0 },
        },
      ],
    },
  },
  {
    id: `${"b".repeat(32)}.bin`,
    tokens: ["MATH 2000", "ADA ALGORITHMS", "Lovelace,Ada"],
    course: {
      prefix: "MATH",
      number: "2000",
      title: "ADA ALGORITHMS",
      sections: [
        {
          sectionNumber: "001",
          instructor: { firstName: "Ada", lastName: "Lovelace" },
          year: "2024",
          term: "Fall",
          grades: { A: 2, B: 2, C: 0, D: 0, F: 0, P: 0, NP: 0, W: 0, I: 0 },
          spot: { rating: 4.6, cei: null, responses: 12, enrolled: 30, evaluation: "2024-fall-7" },
        },
      ],
    },
  },
  {
    id: `${"c".repeat(32)}.bin`,
    tokens: ["PHYS 1410", "MECHANICS", "Curie,Marie"],
    course: {
      prefix: "PHYS",
      number: "1410",
      title: "MECHANICS",
      sections: [
        {
          sectionNumber: "001",
          instructor: { firstName: "Marie", lastName: "Curie" },
          year: "2026",
          term: "Summer",
          grades: { A: 1, B: 0, C: 0, D: 0, F: 0, P: 0, NP: 0, W: 0, I: 0 },
        },
        {
          sectionNumber: "002",
          instructor: { firstName: "Marie", lastName: "Curie" },
          year: "2026",
          term: "Winter",
          grades: { A: 1, B: 0, C: 0, D: 0, F: 0, P: 0, NP: 0, W: 0, I: 0 },
        },
        {
          sectionNumber: "003",
          instructor: { firstName: "Marie", lastName: "Curie" },
          year: "2026",
          term: "Fall",
          grades: { A: 1, B: 0, C: 0, D: 0, F: 0, P: 0, NP: 0, W: 0, I: 0 },
        },
        {
          sectionNumber: "004",
          instructor: { firstName: "Marie", lastName: "Curie" },
          year: "2026",
          term: "Maymester",
          grades: { A: 1, B: 0, C: 0, D: 0, F: 0, P: 0, NP: 0, W: 0, I: 0 },
        },
        {
          sectionNumber: "005",
          instructor: { firstName: "Marie", lastName: "Curie" },
          year: "2026",
          term: "Spring",
          grades: { A: 1, B: 0, C: 0, D: 0, F: 0, P: 0, NP: 0, W: 0, I: 0 },
        },
      ],
    },
  },
];

async function createFixture(key: string | undefined, courses = fixtureCourses) {
  const directory = await mkdtemp(path.join(tmpdir(), "unt-mcp-data-"));
  const blobsDirectory = path.join(directory, "blobs");
  await mkdir(blobsDirectory);

  const manifest = courses.map(({ id, tokens, course }) => ({
    id,
    tokens,
    preview: { prefix: course.prefix, number: course.number, title: course.title },
  }));
  await writeFile(path.join(directory, "manifest.json"), JSON.stringify(manifest));

  for (const { id, course } of courses) {
    const salt = webcrypto.getRandomValues(new Uint8Array(16));
    const iv = webcrypto.getRandomValues(new Uint8Array(12));
    const baseKey = await webcrypto.subtle.importKey(
      "raw",
      encoder.encode(dataKey),
      "PBKDF2",
      false,
      ["deriveKey"]
    );
    const encryptionKey = await webcrypto.subtle.deriveKey(
      { name: "PBKDF2", salt, iterations: 1, hash: "SHA-256" },
      baseKey,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt"]
    );
    const encrypted = await webcrypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      encryptionKey,
      encoder.encode(JSON.stringify(course))
    );

    await writeFile(path.join(blobsDirectory, id), Buffer.from(encrypted));
    await writeFile(
      path.join(blobsDirectory, id.replace(/\.bin$/, ".meta.json")),
      JSON.stringify({
        iv: Buffer.from(iv).toString("base64"),
        salt: Buffer.from(salt).toString("base64"),
        iterations: 1,
      })
    );
  }

  const grades = new GradeData(directory);
  return {
    directory, grades,
    dataSource: {
      async search(query: string) {
        return JSON.parse(await grades.search(query));
      },
      async getCourse(prefix: string, number: string, offset: number, limit: number) {
        const result = await grades.getCourse(prefix, number, offset, limit, key);
        return result && JSON.parse(result);
      },
      async getInstructorCourses(first: string, last: string, offset: number, limit: number) {
        return JSON.parse(await grades.getInstructorCourses(first, last, offset, limit));
      },
    },
    close: () => rm(directory, { recursive: true, force: true }),
  };
}

test("search returns matching courses and instructors from the manifest", async () => {
  const fixture = await createFixture(dataKey);
  try {
    assert.deepEqual(await fixture.dataSource.search(" ADA "), {
      courses: [
        { prefix: "CSCE", number: "1030", title: "ADA PROGRAMMING", path: "/course/CSCE/1030" },
        { prefix: "MATH", number: "2000", title: "ADA ALGORITHMS", path: "/course/MATH/2000" },
      ],
      instructors: [
        { firstName: "Ada", lastName: "Lovelace", path: "/instructor/Lovelace%2CAda" },
      ],
    });
  } finally {
    await fixture.close();
  }
});

test("course reads keep SPOT ratings on the sections that have them", async () => {
  const fixture = await createFixture(dataKey);
  try {
    const rated = await fixture.dataSource.getCourse("MATH", "2000", 0, 5);
    assert.deepEqual(rated?.sections[0].spot, { rating: 4.6, cei: null, responses: 12, enrolled: 30, evaluation: "2024-fall-7" });

    const unrated = await fixture.dataSource.getCourse("CSCE", "1030", 0, 5);
    assert.equal(unrated?.sections.some((section: object) => "spot" in section), false);
  } finally {
    await fixture.close();
  }
});

test("course reads decrypt grade data, drop empty sections, and paginate", async () => {
  const fixture = await createFixture(dataKey);
  try {
    const firstPage = await fixture.dataSource.getCourse(" csce ", "1030", 0, 1);
    assert.deepEqual(firstPage, {
      prefix: "CSCE",
      number: "1030",
      title: "ADA PROGRAMMING",
      path: "/course/CSCE/1030",
      totalSections: 2,
      offset: 0,
      nextOffset: 1,
      totalGrades: 8,
      aggregateGrades: { A: 4, B: 4, C: 0, D: 0, F: 0, P: 0, NP: 0, W: 0, I: 0 },
      gpa: 3.5,
      sections: [
        {
          sectionNumber: "002",
          instructor: { firstName: "Ada", lastName: "Lovelace" },
          year: "2026",
          term: "Spring",
          grades: { A: 1, B: 3, C: 0, D: 0, F: 0, P: 0, NP: 0, W: 0, I: 0 },
        },
      ],
    });

    const secondPage = await fixture.dataSource.getCourse("CSCE", "1030", 1, 1);
    assert.equal(secondPage?.nextOffset, null);
    assert.deepEqual(secondPage?.sections, [
      {
        sectionNumber: "001",
        instructor: { firstName: "Ada", lastName: "Lovelace" },
        year: "2025",
        term: "Fall",
        grades: { A: 3, B: 1, C: 0, D: 0, F: 0, P: 0, NP: 0, W: 0, I: 0 },
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("course sections sort newest semester first within a year", async () => {
  const fixture = await createFixture(dataKey);
  try {
    const course = await fixture.dataSource.getCourse("PHYS", "1410", 0, 10);
    assert.deepEqual(
      course?.sections.map(({ term }: EncryptedCourse["sections"][number]) => term),
      ["Fall", "Summer", "Maymester", "Spring", "Winter"]
    );
  } finally {
    await fixture.close();
  }
});

test("instructor course results paginate in manifest order", async () => {
  const fixture = await createFixture(dataKey);
  try {
    assert.deepEqual(await fixture.dataSource.getInstructorCourses("Ada", "Lovelace", 0, 1), {
      firstName: "Ada",
      lastName: "Lovelace",
      totalCourses: 2,
      offset: 0,
      nextOffset: 1,
      courses: [
        { prefix: "CSCE", number: "1030", title: "ADA PROGRAMMING", path: "/course/CSCE/1030" },
      ],
    });
    assert.deepEqual(await fixture.dataSource.getInstructorCourses("Ada", "Lovelace", 1, 1), {
      firstName: "Ada",
      lastName: "Lovelace",
      totalCourses: 2,
      offset: 1,
      nextOffset: null,
      courses: [
        { prefix: "MATH", number: "2000", title: "ADA ALGORITHMS", path: "/course/MATH/2000" },
      ],
    });
  } finally {
    await fixture.close();
  }
});

test("course reads require NEXT_PUBLIC_DATA_KEY while manifest search remains available", async () => {
  const fixture = await createFixture(undefined);
  try {
    await assert.rejects(fixture.dataSource.getCourse("CSCE", "1030", 0, 1), {
      message: "NEXT_PUBLIC_DATA_KEY is required to read course grades",
    });
    assert.deepEqual((await fixture.dataSource.search("ada")).courses, [
      { prefix: "CSCE", number: "1030", title: "ADA PROGRAMMING", path: "/course/CSCE/1030" },
      { prefix: "MATH", number: "2000", title: "ADA ALGORITHMS", path: "/course/MATH/2000" },
    ]);
  } finally {
    await fixture.close();
  }
});

test("concurrent course pages share totals and never reuse a different key's grades", async (t) => {
  const fixture = await createFixture(dataKey);
  t.after(fixture.close);
  for (const [offset, limit] of [[-1, 25], [0, 0], [0, 51], [1.5, 10], [0, NaN], [Infinity, 10], [2 ** 53, 5]]) {
    await assert.rejects(fixture.grades.getCourse("CSCE", "1030", offset, limit, dataKey), /Invalid page/);
  }
  const pages = await Promise.all(Array.from({ length: 64 }, (_, i) =>
    fixture.dataSource.getCourse("csce", "1030", i % 2, 1)
  ));
  for (const [i, page] of pages.entries()) {
    assert.equal(page.offset, i % 2);
    assert.equal(page.totalGrades, 8);
    assert.equal(page.gpa, 3.5);
    assert.equal(page.sections[0].sectionNumber, i % 2 === 0 ? "002" : "001");
  }
  await assert.rejects(fixture.grades.getCourse("CSCE", "1030", 0, 1, "wrong-key"), /decrypt/);
  await assert.rejects(fixture.grades.getCourse("CSCE", "1030", 0, 1), /NEXT_PUBLIC_DATA_KEY/);
  await rm(path.join(fixture.directory, "blobs", fixtureCourses[0].id));
  const end = await fixture.dataSource.getCourse("CSCE", "1030", Number.MAX_SAFE_INTEGER, 50);
  assert.equal(end.offset, Number.MAX_SAFE_INTEGER);
  assert.deepEqual(end.sections, []);
  assert.equal(end.nextOffset, null);
});

test("a catalog larger than the cache evicts old courses and reloads them on demand", async (t) => {
  const template = fixtureCourses[1].course;
  const sections = Array.from({ length: 300 }, (_, i) => ({ ...template.sections[0], sectionNumber: String(i) }));
  const courses = Array.from({ length: 256 }, (_, i) => ({
    id: i.toString(16).padStart(32, "0") + ".bin",
    tokens: [`MATH ${2000 + i}`, template.title],
    course: { ...template, number: String(2000 + i), sections },
  }));
  const bytesPerCourse = Buffer.byteLength(JSON.stringify(courses[0].course));
  const budget = 16 * 1024 * 1024;
  assert.ok(bytesPerCourse * courses.length > budget);
  const fixture = await createFixture(dataKey, courses);
  t.after(fixture.close);
  const readAll = () => courses.map(async ({ course }) => {
    const page = await fixture.dataSource.getCourse(course.prefix, course.number, 299, 1);
    assert.equal(page.number, course.number);
    assert.equal(page.sections[0].sectionNumber, "299");
  });
  await Promise.all(readAll());
  const blobs = path.join(fixture.directory, "blobs");
  await rename(blobs, blobs + "-offline");
  const offline = await Promise.allSettled(readAll());
  const hits = offline.filter(result => result.status === "fulfilled").length;
  assert.ok(hits > 0 && hits * bytesPerCourse <= budget);
  for (const result of offline) {
    if (result.status === "rejected") assert.match(result.reason.message, /Could not read grade data/);
  }
  await rename(blobs + "-offline", blobs);
  await Promise.all(readAll());
});

test("corrupt grade files fail without disclosing paths and can be retried after repair", async (t) => {
  const fixture = await createFixture(dataKey);
  t.after(fixture.close);
  const manifest = path.join(fixture.directory, "manifest.json");
  const blob = path.join(fixture.directory, "blobs", fixtureCourses[0].id);
  const metadata = blob.replace(/\.bin$/, ".meta.json");
  const original = await readFile(manifest, "utf8");
  const ciphertext = await readFile(blob);
  const meta = JSON.parse(await readFile(metadata, "utf8"));
  const course = () => fixture.dataSource.getCourse("CSCE", "1030", 0, 1);
  const rejected = async () => assert.rejects(course(), (error: Error) => {
    assert.ok(!error.message.includes(fixture.directory));
    assert.ok(!error.message.includes(dataKey));
    return true;
  });

  await writeFile(manifest, original.replace(fixtureCourses[0].id, "../private.bin"));
  await rejected();
  await writeFile(manifest, original);
  await writeFile(metadata, JSON.stringify([meta.iv, meta.salt, meta.iterations]));
  await rejected();
  for (const iterations of [0, -1, 1_000_001]) {
    await writeFile(metadata, JSON.stringify({ ...meta, iterations }));
    await rejected();
  }
  await writeFile(metadata, JSON.stringify(meta));
  const damaged = Buffer.from(ciphertext);
  damaged[damaged.length - 1] ^= 1;
  await writeFile(blob, damaged);
  await rejected();
  await writeFile(blob, ciphertext);
  assert.equal((await course()).totalGrades, 8);
});
