import type { GradeData } from "./grades";

export interface CartItem extends GradeData {
  courseId: number;
  prefix: string;
  number: string;
  title: string;
  gpa: number | null;
  sectionCount: number;
}
