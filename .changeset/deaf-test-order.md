---
'@skysa/client': patch
---

`describeFailures`' test of a scheduler left deaf by an `offline` during a backoff queues its edit before the focus, so the focus's run is what sends it. Queued after, the edit could land once that run had read the queue, and then only its debounce would send it, which the test's fake clock never brings due: over an app's IndexedDB store it failed now and then on how fast the store was, not on the scheduler (skysa-draw's `tests/sync/scheduler.failures.dexie.test.ts`). Taken deaf, the focus is ignored and the test fails as before.
