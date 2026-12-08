# Saved courses and PDF

Students can keep a course across reloads, export their selections, and remove a saved course.

## Sub-features

- `saved-reload` add a bookmark from a course page and reopen the cart.
- `saved-export-remove` download the saved-course PDF and remove the bookmark.

## How to get to it (user POV)

Use **Save bookmark** on the course page, then the saved-courses link in the navbar. The saved list also has the direct URL `/cart`.

## Driving it with Playwright

Preconditions: The browser starts with an empty cart.

Run the launcher with `--grep '@doctor|@saved'`. Save CSCE 1100 and open **Saved courses with 1 items**. Reload and confirm the CSCE 1100 heading. Click **Download PDF** and check the downloaded PDF contains the course code. Click **Remove saved course**, reload, and confirm **No saved courses yet**.

## Gotchas

The cart belongs to the browser profile. Keep the same context across both reloads. Register the download listener before clicking; the file is retained alongside the trace.
