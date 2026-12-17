# @skysa/protocol

## 1.2.2

### Patch Changes

- 757d9be: A Dropbox connection's name is the person, their email and their team, so that accounts that share one email can be told apart.
  Dropbox lets several accounts or workspaces share one email address, and the name used to be the email alone, so two of them read the same in an app's account list.
  It is now `Name (email) · Team`, built from `get_current_account`'s `name.display_name`, `email` and `team.name`.
  Whatever of those is missing is left out, a team with nothing else is `Dropbox · Team`, and nothing at all is still `Dropbox`.
  A connection keeps the name it was stored with until it connects again, which stores the new one.
  
  `EntitlementSubject.displayName`'s JSDoc and `docs/ARCHITECTURE.md` now say that a policy decides by `accountId`, never by the name: two accounts can share it.

## 1.2.1

### Patch Changes

- 4b0c85e: `skysa/no-effects` reports an effect imported or destructured by name at each place it is used, not once where it is bound, so an app's `eslint-suppressions.json`, which counts problems per rule per file, counts each call rather than each import.
  Before, a file that already imported `useEffect` could call it again with no count rising.
  A use is any read outside a type: a call, a bare read, a JSX tag, an object shorthand or an `export { … }`; `typeof useEffect` in a type is not one.
  A binding or a member read such as `React.useEffect` handed straight to another name (`const go = useEffect`, `go = React.useEffect`, `go ??= useEffect`, a default value) is followed, and each use of that name is counted in its place, also through a type assertion, `!`, a type argument, a comma, `||`, `&&`, `??`, `?:` or `.bind(…)`.
  A binding or member read with no such use is still one problem where it is written, and a re-export from `react` is unchanged.
  The same holds in files that the TypeScript parser does not read, such as `.js` files an app adds to `hardening.effects.files`.
  What is counted is the places that name an effect: one named inside a wrapper function, an object, an array, a class field or a call's argument is one problem however often it is reached, so the counting narrows the way around a baseline and does not close it.
  Messages and options are unchanged.
  
  What an app with `hardening.effects` on must do once on upgrading: a file that uses an imported or destructured effect more than once now reports more problems than its count, so lint fails there.
  Raise those counts with ESLint's own step, `eslint . --suppress-rule skysa/no-effects` (or its `--prune-suppressions` afterwards), and raise the app's ceiling on its baseline, if it keeps one, once to the new total.
  The counts only go down again from there.
  
  An app that switches hardening on needs a test that runs `switchedOff(code, filename)` from `@skysa/eslint-config` over its files and fails on what it returns.
  Lint alone does not hold the baseline: a baselined file can drop one of its comments and add a new effect under `// eslint-disable-next-line skysa/no-effects -- why`, which `skysa/no-comments` reports in place of the comment it replaced, so no count moves, the new effect is never reported, and lint passes.
  `docs/decisions/0004-lint-hardening.md` and the JSDoc of `skysa()` and `switchedOff` now say so.
  
  `useInstanceConfig(client)` no longer renders in a loop when its caller makes the client during render.
  Each render had a new client, so it asked again and set a new answer object, which rendered again; an answer equal to the one it holds no longer renders.
  Its JSDoc now says the client must be stable, made once outside render: a client made during render still sends one `/api/config` request per render and shares nothing between components.

## 1.2.0

No changes in this release.

## 1.1.0

No changes in this release.

## 1.0.0

### Major Changes

- bf5f712: The kit's first stable version, made once skysa-notes ran on it in production (its 3.0.0, 2026-11-12). Nothing changed from 0.2.0, so an app on 0.2.0 moves to 1.0.0 without changing anything.
  
  What changes is what the number promises. From 1.0, a minor is a feature an app can take as it is, and only a major asks anything of an app, so a range of `^1.0.0` takes every version an app can take unchanged. Before 1.0, a minor could ask an app to act.

## 0.2.0

### Minor Changes

- 7986603: `AUTH_MODE` is gone, with the `users` and `identities` tables (skysa-notes#118): every connected account is its own silo, and there was never another way to run.
  
  - **The server** no longer reads `AUTH_MODE`. A deployment that still sets it boots and logs a line asking for it to be removed (`envWarnings`), except for `account-first`, which is still refused at boot. `AppConfig` has no `authMode`.
  - **Migration `0007_drop_sign_in_tables`** drops `identities` and then `users`, which nothing ever read. Apply it as any other: `wrangler d1 migrations apply`, with `migrations_dir` at this package's `migrations/`.
  - **`/api/config`** still sends `authMode: 'storage-first'`, a fixed value, so an app from before this change, which requires it, keeps working.
  - **The client** no longer reads `authMode`: `InstanceConfig` has no such field.
  - **`@skysa/protocol`** no longer exports `AUTH_MODES` or `AuthMode`.

## 0.1.0

### Minor Changes

- e9c06c2: The first release: the layers skysa-notes is built on, moved here with their history, as seven packages at one version.
