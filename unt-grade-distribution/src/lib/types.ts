import type { GradeData } from "./grades";

/** Saved course item — stored in localStorage */
export interface CartItem extends GradeData {
  courseId: number;
  prefix: string;
  number: string;
  title: string;
  gpa: number | null;
  sectionCount: number;
}
