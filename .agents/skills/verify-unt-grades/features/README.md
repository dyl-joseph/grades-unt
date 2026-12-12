# UNT Grades verification map

Use the [launch and doctor commands](../SKILL.md) before investigating a journey. The fixture gives CSCE 1100 eight students in two semesters. Ada Fixture teaches one CSCE section and the two-student MATH 1200 section. Every browser journey starts with a fresh profile.

| Feature | Test tag | Evidence |
| --- | --- | --- |
| [Search](search.md) | `@search` | Keyboard and pointer selection trace |
| [Course and instructor grades](grades.md) | `@grades` | Semester filters and navigation trace |
| [Saved courses and PDF](saved.md) | `@saved` | Reloaded cart and downloaded PDF |
| [Comparison](compare.md) | `@compare` | Both panel summaries |
| [MCP](mcp.md) | `@mcp` | JSON-RPC response bodies and HTTP trace |
| Links, suggestions, and missing pages | `@navigation` | Recovery to the home page |
| Themes and sharing | `@preferences` | Theme changes and clipboard contents |
| Encrypted demo, when present | `@demo` | Failed attempts followed by decryption |

Run `npm --prefix unt-grade-distribution run test:bombadil` to include the [explorations](../../../../unt-grade-distribution/bombadil/explore.spec.mjs) and [edge cases](../../../../unt-grade-distribution/bombadil/edges.spec.mjs) at both widths. Filter with `-- --grep @grades` to check response-weighted evaluations, absent ratings, retry messages and non-letter grades. CSCE 1100 has four evaluation responses. Lee Example teaches MUSI 1300 with four non-letter grades and ART 1400 with a single D. The five enrollments should give Lee a GPA of 1.00.

Use `@charts` for tooltip values, `@layout` for responsive controls and intentional layout failures, and `@bombadil` for the route inventory and randomized actions.
