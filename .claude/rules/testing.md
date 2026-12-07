---
paths:
  - "js/**"
  - "css/**"
  - "tests/**"
  - "index.html"
  - "sw.js"
---

# Testing (required after every change)

## Before reporting done
1. Syntax (node checks one file per call): `for f in js/*.js sw.js tests/*.js; do node --check "$f"; done`.
2. Unit tests: open http://localhost:4008/tests/. Everything must pass.
3. UI flows in the browser pane, at desktop size and the mobile preset.
4. Results written in `docs/test-results.md`.

## Unit tests
- Every feature or fix gets **positive and negative** cases in `tests/*.test.js`, registered in `tests/runner.js`.
- Tests use their own database (`web-reader-test`, reset before each test) and must never touch the real library.
- Never skip, delete, or weaken a test to get green. A known open bug stays as a failing test with a `// BUG:` note explaining it, and you report it.

## UI flows
- Cover the happy path plus invalid input, cancel, outside click on dialogs, and empty states.
- The browser pane has no `showDirectoryPicker`. Inject generated EPUBs (`tests/fixtures.js` `makeEpub`) through `scanEntries` and `setSessionFiles`. Simulate file pickers by stubbing `HTMLInputElement.prototype.click`.
- Afterwards, remove the test data you created (database `web-reader` in the pane, `sessionStorage`), and reset the viewport.

## Results file
- Columns: date, case, positive/negative, expected, actual, pass/fail.
- List bugs found and fixed during the test as "PASS after fix", and list what could not be tested and why.
- Don't report a change as done while a test fails.
