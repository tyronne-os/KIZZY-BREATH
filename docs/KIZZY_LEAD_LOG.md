
## 2026-11-28 09:30 UTC
- Asked: Real task: tools/lead.mjs ignores --help and sends it to Kizzy as a task. Make 'node tools/lead.mjs --help' (and -h) print a short usage text and exit without calling the server. Run it to prove it works, and run node tools/tests/lead.test.mjs.
- Result: Done. `node tools/lead.mjs --help` and `node tools/lead.mjs -h` now print usage text and exit without calling the server. All 8 tests in `tools/tests/lead.test.mjs` pass.
- Changed: tools/lead.mjs
- Last check: passed (node tools/tests/lead.test.mjs)
