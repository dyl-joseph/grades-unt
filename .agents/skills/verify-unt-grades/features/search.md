# Search

A student can find a course by code or an instructor by name.

## Sub-features

- `search-keyboard` select a course suggestion with the keyboard.
- `search-navbar` use the navbar to start another search and select an instructor with the pointer.

## How to get to it (user POV)

Use the search field on the homepage. On a course page, use the search field in the main navigation.

## Driving it with Playwright

Preconditions: CSCE 1100 and Ada Fixture appear in the run’s manifest.

Run the launcher with `--grep '@doctor|@search'`. Enter `CSCE1100` in the **Search courses or instructors** combobox. Wait for the CSCE 1100 option, press Arrow Down and Enter, and check the Verification Algorithms heading. Enter `Fixture, Ada` in the navbar and click the matching option. The instructor heading reads **Ada Fixture**.

## Gotchas

Suggestions are debounced. Wait for the option before sending Enter. Instructor suggestions display surname first.
