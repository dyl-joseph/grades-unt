import assert from "node:assert/strict";
import test from "node:test";
import {
  aggregateGrades,
  calculateGPA,
  formatCount,
  gpaColor,
  toChartData,
  toGradeData,
} from "./grades";

test("counts use singular labels only for one", () => {
  assert.equal(formatCount(0, "item"), "0 items");
  assert.equal(formatCount(1, "section"), "1 section");
  assert.equal(formatCount(1, "total student"), "1 total student");
  assert.equal(formatCount(2, "student"), "2 students");
});

const emptyGrades = {
  gradeA: 0,
  gradeB: 0,
  gradeC: 0,
  gradeD: 0,
  gradeF: 0,
  gradeP: 0,
  gradeNP: 0,
  gradeW: 0,
  gradeI: 0,
  totalEnroll: 0,
};

test("calculateGPA returns null when no letter grades exist", () => {
  const data = { ...emptyGrades, gradeP: 10, totalEnroll: 10 };
  assert.equal(calculateGPA(data), null);
});

test("calculateGPA returns 4.0 when all students got an A", () => {
  const data = { ...emptyGrades, gradeA: 20, totalEnroll: 20 };
  assert.equal(calculateGPA(data), 4.0);
});

test("calculateGPA returns 0.0 when all students got an F", () => {
  const data = { ...emptyGrades, gradeF: 10, totalEnroll: 10 };
  assert.equal(calculateGPA(data), 0.0);
});

test("calculateGPA computes weighted average correctly", () => {
  const data = { ...emptyGrades, gradeA: 10, gradeB: 10, totalEnroll: 20 };
  assert.equal(calculateGPA(data), 3.5);
});

test("toChartData returns one entry per grade in GRADE_ORDER", () => {
  const data = { ...emptyGrades, gradeA: 5, gradeB: 5, totalEnroll: 10 };
  const result = toChartData(data);
  assert.equal(result.length, 9);
  assert.deepEqual(
    result.map((r) => r.grade),
    ["A", "B", "C", "D", "F", "P", "NP", "W", "I"]
  );
});

test("toChartData calculates percentage relative to totalEnroll", () => {
  const data = { ...emptyGrades, gradeA: 1, totalEnroll: 4 };
  const aEntry = toChartData(data).find((r) => r.grade === "A")!;
  assert.equal(aEntry.count, 1);
  assert.equal(aEntry.percentage, 25);
});

test("toGradeData maps every grade and sums all nine categories", () => {
  assert.deepEqual(
    toGradeData({ A: 1, B: 2, C: 3, D: 4, F: 5, P: 6, NP: 7, W: 8, I: 9 }),
    {
      gradeA: 1,
      gradeB: 2,
      gradeC: 3,
      gradeD: 4,
      gradeF: 5,
      gradeP: 6,
      gradeNP: 7,
      gradeW: 8,
      gradeI: 9,
      totalEnroll: 45,
    }
  );
});

test("toGradeData preserves an empty distribution", () => {
  assert.deepEqual(
    toGradeData({ A: 0, B: 0, C: 0, D: 0, F: 0, P: 0, NP: 0, W: 0, I: 0 }),
    emptyGrades
  );
});

test("aggregateGrades sums two sections correctly", () => {
  const s1 = { ...emptyGrades, gradeA: 10, gradeB: 5, totalEnroll: 15 };
  const s2 = { ...emptyGrades, gradeA: 5, gradeC: 10, totalEnroll: 15 };
  const result = aggregateGrades([s1, s2]);
  assert.equal(result.gradeA, 15);
  assert.equal(result.gradeB, 5);
  assert.equal(result.gradeC, 10);
  assert.equal(result.totalEnroll, 30);
});

test("aggregateGrades returns empty grades for an empty array", () => {
  const result = aggregateGrades([]);
  assert.deepEqual(result, emptyGrades);
});

test("gpaColor returns green for GPA >= 3.5", () => {
  assert.equal(gpaColor(4.0), "gpa-high");
  assert.equal(gpaColor(3.5), "gpa-high");
});

test("gpaColor returns yellow for GPA between 2.5 and 3.5", () => {
  assert.equal(gpaColor(3.0), "gpa-mid");
  assert.equal(gpaColor(2.5), "gpa-mid");
});

test("gpaColor returns orange for GPA between 2.0 and 2.5", () => {
  assert.equal(gpaColor(2.0), "gpa-low");
});

test("gpaColor returns red for GPA below 2.0", () => {
  assert.equal(gpaColor(1.5), "gpa-failing");
});

test("gpaColor returns gray for null GPA", () => {
  assert.equal(gpaColor(null), "gpa-none");
});
