---
'@skysa/client': patch
---

The failures suite's "is not left deaf" test (`describeFailures`, `@skysa/client/testing`) waits for the focus's sync to end and then moves the clock past the edit's debounce, rather than racing the edit against that sync: it failed on a busy machine when the edit was queued after the sync had pushed.
