---
'@skysa/protocol': minor
'@skysa/storage': minor
'@skysa/sync': minor
'@skysa/server': minor
'@skysa/client': minor
'@skysa/pwa': minor
'@skysa/eslint-config': minor
---

`@skysa/sync/testing` exports two helpers an app's own engine tests need beside `syncWorld`: `remoteAt(provider, path)`, what the remote holds at a path, and `editHere(store, note, content)`, the user's edit as the store holds it, the row dirty and its write queued.
An app that wrote its own copies can drop them.
