---
'@skysa/server': patch
'@skysa/protocol': patch
'@skysa/storage': patch
'@skysa/sync': patch
'@skysa/client': patch
'@skysa/pwa': patch
'@skysa/eslint-config': patch
---

A Dropbox connection's name is the person, their email and their team, so that accounts that share one email can be told apart.
Dropbox lets several accounts or workspaces share one email address, and the name used to be the email alone, so two of them read the same in an app's account list.
It is now `Name (email) · Team`, built from `get_current_account`'s `name.display_name`, `email` and `team.name`.
Whatever of those is missing is left out, a team with nothing else is `Dropbox · Team`, and nothing at all is still `Dropbox`.
A connection keeps the name it was stored with until it connects again, which stores the new one.

`EntitlementSubject.displayName`'s JSDoc and `docs/ARCHITECTURE.md` now say that a policy decides by `accountId`, never by the name: two accounts can share it.
