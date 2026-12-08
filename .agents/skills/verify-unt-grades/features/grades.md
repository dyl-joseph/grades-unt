# Course and instructor grades

Students can filter course sections by semester and follow links to the instructor's other courses.

## Sub-features

- `grades-semester` filter the section list independently of the grade distribution.
- `grades-links` open an instructor from a section and another course from that instructor's page.

## How to get to it (user POV)

Open CSCE 1100 from search or visit `/course/CSCE/1100`. Instructor names in section cards link to the instructor page, which lists courses in the selected semesters.

## Driving it with Playwright

Preconditions: CSCE 1100 has sections in Spring 2026 and Fall 2025.

Run the launcher with `--grep '@doctor|@grades'`. In the section summary, uncheck **Fall 2025**. Section 002 disappears while section 001 remains. Fall stays checked in the distribution controls. Click **Fixture, Ada**, confirm the CSCE 1100 link, then follow **MATH 1200** to Verification Algebra.

## Gotchas

Both filter groups use the label **Semesters**. Scope the checkbox to `#course-summary-semesters` and check the independent value in `#course-distribution-semester`.
