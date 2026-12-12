import path from "node:path";
import { GradeData, MAX_PAGE_SIZE } from "@unt-grades/api";
import { createMcpHandler } from "mcp-handler";
import { z } from "zod";

const gradeData = new GradeData(path.join(process.cwd(), "public", "encrypted"));

function result(encoded: string) {
  const value = JSON.parse(encoded);
  return {
    content: [{ type: "text" as const, text: JSON.stringify(value) }],
    structuredContent: value,
  };
}

function notFound() {
  return { content: [{ type: "text" as const, text: "Course not found" }], isError: true };
}

const paging = {
  offset: z.number().int().nonnegative().default(0),
  limit: z.number().int().min(1).max(MAX_PAGE_SIZE).default(25),
};

export const handler = createMcpHandler((server) => {
  server.registerTool("search_grades", {
    title: "Search UNT courses and instructors",
    description: "Search the deployed UNT grade data by course code, course title, or instructor name. Returns up to eight courses and eight instructors.",
    inputSchema: z.object({ query: z.string().trim().min(2).max(100) }),
    annotations: { readOnlyHint: true },
  }, async ({ query }) => result(await gradeData.search(query)));

  server.registerTool("get_course_grades", {
    title: "Get UNT course grade distributions",
    description: "Get grade counts for a course's sections and aggregate GPA. GPA uses A through F only. A section may include spot, its Student Perceptions of Teaching evaluation: rating is the 0-5 median overall rating, cei the 1-7 challenge and engagement index, responses the completed questionnaires. Sections are paginated; use nextOffset to continue.",
    inputSchema: z.object({
      prefix: z.string().trim().min(1).max(12),
      number: z.string().trim().min(1).max(12),
      ...paging,
    }),
    annotations: { readOnlyHint: true },
  }, async ({ prefix, number, offset, limit }) => {
    const course = await gradeData.getCourse(prefix, number, offset, limit, process.env.NEXT_PUBLIC_DATA_KEY);
    return course ? result(course) : notFound();
  });

  server.registerTool("get_instructor_courses", {
    title: "List courses taught by a UNT instructor",
    description: "List courses associated with an exact instructor name in the deployed grade data. Use get_course_grades for section details.",
    inputSchema: z.object({
      firstName: z.string().trim().min(1).max(100),
      lastName: z.string().trim().min(1).max(100),
      ...paging,
    }),
    annotations: { readOnlyHint: true },
  }, async ({ firstName, lastName, offset, limit }) =>
    result(await gradeData.getInstructorCourses(firstName, lastName, offset, limit))
  );
}, {
  serverInfo: { name: "unt-grades", version: "0.1.0" },
  instructions: "Read-only UNT course and instructor grade data. Search for a course or instructor, then request course distributions. Paths in results are relative to this server's origin.",
});
