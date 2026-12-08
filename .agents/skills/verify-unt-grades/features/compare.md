# Compare a course and an instructor

The comparison page displays separate enrollment and GPA summaries for two selections.

## Sub-features

- `compare-course` carry the course selection into the left panel.
- `compare-instructor` search for an instructor in the right panel and check both summaries.

## How to get to it (user POV)

Use **Compare** on a course or instructor page, or open `/compare` for an empty comparison. The journey exercises all three entry points.

## Driving it with Playwright

Preconditions: Ada Fixture teaches both fixture courses.

Run the launcher with `--grep '@doctor|@compare'`. Follow **Compare** on the course page. Check the left panel shows Verification Algorithms. Enter `Fixture, Ada` in **Right side search** and click the matching professor. The course has eight students and GPA 3.13. Ada's two sections have six students and GPA 3.17. Repeat from Ada's instructor page and select MATH 1200 on the right. It has two students and GPA 2.00. Visit the empty comparison directly and select CSCE 1100 on the left.

## Gotchas

A course link preselects the course on the left and sets the right side to professors. A direct visit starts without that selection.
