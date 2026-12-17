# @skysa/client

## 1.2.2

### Patch Changes

- 757d9be: A Dropbox connection's name is the person, their email and their team, so that accounts that share one email can be told apart.
  Dropbox lets several accounts or workspaces share one email address, and the name used to be the email alone, so two of them read the same in an app's account list.
  It is now `Name (email) · Team`, built from `get_current_account`'s `name.display_name`, `email` and `team.name`.
  Whatever of those is missing is left out, a team with nothing else is `Dropbox · Team`, and nothing at all is still `Dropbox`.
  A connection keeps the name it was stored with until it connects again, which stores the new one.
  
  `EntitlementSubject.displayName`'s JSDoc and `docs/ARCHITECTURE.md` now say that a policy decides by `accountId`, never by the name: two accounts can share it.
- Updated dependencies [757d9be]
  - @skysa/protocol@1.2.2
  - @skysa/storage@1.2.2
  - @skysa/sync@1.2.2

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
- Updated dependencies [4b0c85e]
  - @skysa/protocol@1.2.1
  - @skysa/storage@1.2.1
  - @skysa/sync@1.2.1

## 1.2.0

### Minor Changes

- 8fb8623: The connect gate's rules, which every app had copied, are the client's, with the words left to each app:
  
  - `askAboutConnectCode(client, code)` asks the operator's policy about a typed code and holds what it takes, answering with a `ConnectCodeOutcome`: `accepted`, `refused` (with the policy's reason), `tooMany` or `unchecked`.
  - `askHeldCodeAgain(client, { asksForCode, refused, now })` asks again about a value the policy gave to hold: at most once an hour, counted from the policy's last word or this device's last asking, answered or not, and at once after a refused connect about a value nothing has happened to in that load; a clock set back counts as due once. It calls `asksForCode` only once a value is held and due, asks nothing where the value changed meanwhile, and asks under a Web Lock so that two tabs opening together ask once, waiting for it after a refused connect. A pass the policy takes again is renewed, never shown. The held code's record keeps when it was last asked about again (`tried`); one stored before reads as never.
  - `codeWasRefused({ refused, code })` says whether a refused connect is about the typed code.
  - `useConnectCodeHeldUntil(onLapse?)` follows the held code as stored, lets it go by a timer as its hold ends (capped at the longest timer a browser counts), at once where it finds one already ended, and tells `onLapse` which typed code it showed ran out.
  
  Reading the held code no longer lets go of one that has run out during the read, and so no longer tells every watcher in the middle of a render: what has run out reads as nothing, and is let go of just after, in a microtask, where it has run out by the device's clock.
- 0ad631b: The shared lint can refuse what an agent reaches for to patch over a design, each with a message that says what to write instead:
  
  - `skysa/no-effects` refuses `useEffect`, `useLayoutEffect`, `useInsertionEffect` and `useEffectEvent` in source, imported, renamed, re-exported, destructured, or reached through `React.`, a namespace or `default` import, `await import('react')` or a `const` alias of one.
  - `skysa/no-timers` refuses `setTimeout`, `setInterval`, `setImmediate`, `requestAnimationFrame`, `requestIdleCallback` and `queueMicrotask` in source, as globals (`.call`, `.apply`, `.bind` and `Reflect.apply` included), through `globalThis`, `window`, `self` or `global` (cast, aliased, destructured, by a literal key under a cast, or read with `Reflect.get` or `Reflect.get.call`), or from `node:timers`, however it is imported or re-exported; any read of one of those global objects or of `scheduler` by a key worked out at run time (`globalThis['set' + 'Timeout']`, `window[name]`, `window[name] ??= f`, `Reflect.get(self, key)`), with a message of its own, since it cannot be shown not to be a timer; and the deferrals that stand in for a timer: a `.then`, `.catch` or `.finally` straight on `Promise.resolve(…)`, `new MessageChannel()`, and the global `scheduler.postTask` and `scheduler.yield`.
  - `skysa/no-comments` refuses every comment but `/** JSDoc */` directly on an exported declaration or a member of an exported type, a directive to a tool in the form that tool reads, and a comment that is nothing but a URL, one problem per line; and it refuses an `eslint-disable` that names a `skysa/` rule or no rule at all.
    A directive that switches a check off must say why: an `eslint-disable`, `eslint-disable-line` or `eslint-disable-next-line` that names its rules needs a reason after ` -- `, and `@ts-expect-error` or `@ts-ignore` needs text after it, so an app switching the rule on will see each of its directives without one reported, and fixes it by writing the reason, not by counting it in `eslint-suppressions.json`.
  
  They are off until an app asks for them, by key, through a new `hardening` option of `skysa()`:
  
  ```js
  skysa({
  	root: import.meta.dirname,
  	hardening: {
  		effects: { allow: ['src/effects.ts'], hint: 'Use the hooks in src/effects.ts.' },
  		timers: { allow: ['src/timers.ts'], hint: 'Use setTimer, sleep or afterThis from src/timers.ts.' },
  		comments: { hint: 'Say why in docs/decisions/.' },
  	},
  });
  ```
  
  Each key's `hint` is optional: a nonempty sentence that every message of that rule ends with, so the message names your own primitives rather than describing them.
  Leave it out and the message is the rule's own.
  
  An app that imports its clock and `useLatest` from `@skysa/client`, rather than keeping copies, lists no `allow` and lets the hint name them:
  
  ```js
  skysa({
  	root: import.meta.dirname,
  	hardening: {
  		effects: { hint: 'Import useLatest from @skysa/client.' },
  		timers: { hint: 'Import setTimer, sleep or afterThis from @skysa/client.' },
  	},
  });
  ```
  
  With no `allow`, the message says to use what the repository imports and the hint says where that is; without a hint either, it says to use what the repository already imports, and only if it has none, to propose a controlled module.
  
  Effects and timers are refused in `**/src/**/*.{ts,tsx}`, or the `files` given, outside `*.test.*` files and the `allow` globs, which name the app's own controlled modules.
  Comments are refused in every file `skysa()` lints anyway, `.ts`, `.tsx`, `.js`, `.mjs` and `.cjs`, so switching them on lints no file that was not linted before; `comments` takes `files`, `ignores` and `directives`, regular expression sources for the app's own tool directives.
  The rules' blocks come after the app's `blocks`, so a block of the app's cannot switch one off.
  The plugin is exported as `plugin`, and registered by `skysa()` whether or not a rule is on; its `meta` names this package and its version, so `eslint --cache` reads every file again after an upgrade.
  A comment that disables a rule silences the rule itself, so `switchedOff(code, filename)` is exported too: it reads a file with inline config ignored and returns each comment that switches a `skysa/` rule off, or every rule, for an app's own test to run over its files.
  It reads a file wherever it is, inside the current directory or not, and returns a file it cannot parse, or finds no configuration for, as a finding of its own rather than as nothing.
  
  An app with comments already in place can count them rather than rewrite them: `eslint . --suppress-rule skysa/no-comments` writes `eslint-suppressions.json`, which `eslint .` reads, and `eslint . --prune-suppressions` lowers it as they are deleted.
  Add `eslint-suppressions.json` to `.prettierignore`, since ESLint writes it in its own format.
  
  `@skysa/client` calls no effect or timer of its own outside two modules, and exports what they export: `setTimer(callback, ms)`, which returns its cancel, `sleep(ms)` and `afterThis(callback)`, and `useLatest(value)`, a getter for the value its component was last committed with, which every layout and passive effect of that commit already reads, a child's included.
  An app can import these from `@skysa/client` rather than keep copies of its own; they need no entry in `hardening.timers.allow` or `hardening.effects.allow`, which name the app's own files, since its lint never reaches into `node_modules`.
  `useConnectCodeHeldUntil` now calls `onLapse` synchronously, within the call that lets the code go, as the store reports the lapse: once React has been told to render and before that render, rather than in the commit after, so a code let go of after its end is told as a lapse even where another is held straight after it in the same task.
  An `onLapse` that throws stops neither the render nor the other hooks watching; what it threw is thrown again in a microtask.
  `useInstanceConfig` renders `{ kind: 'asking' }` on a server, as it did before.
  `@skysa/server` asks a relay hub to close a revoked grant's sockets without first deferring through `Promise.resolve().then`; a hub that throws or rejects is still logged and still leaves the revoke a success.
- 4ea5464: A refusal stands until something answers it. The scheduler's status keeps `refusal` and `denial` from the server's refusal until a token is had again, whatever the phase: a run that asks again, going offline, a backoff, a pause and a cancel's hold no longer clear it, and a token had mid-run clears it at once. An app that shows `refusal` without asking the phase now shows it through those, which is what it is for. A refusal answered outside a run, by a file read or another tab, is followed by a run, which a backoff under way is left to. A connection let go, or shown again after another source, is asked afresh. Where the provider refuses even a fresh token, the status now says `reauthorize_required`, until a run's pull gets through, where it said only the error `authorization required`.
  
  `needsReconnect(status)` is exported: true for `credential_required`, `credential_revoked` and `reauthorize_required`, whatever the phase. It can replace an app's copy, which asked it of `attention` alone; a copy kept goes on working as before.
  
  A run that follows one superseded part-way (the connection re-bound mid-sync) no longer starts with the old run's `progress`.
  
  A status with nothing refused now leaves `refusal` and `denial` out, where some had them as `undefined`. A test of an app's own that expects `{ refusal: undefined }` with `toMatchObject` reads the field instead; the shared suites already do.

### Patch Changes

- 53af0ab: An op whose request was aborted counts no attempt. `createSyncEngine` takes a `signal`: once it is aborted, a failed op keeps its attempts and the push starts no further op. The scheduler gives each session's engine its own signal, and `pause` no longer gives every op its attempts back once the run lets go. That release wiped an op given up on for a reason of its own, and could wipe what a run resumed meanwhile had counted (#20, item 3).
- f88b3c1: `describeFailures`' test of a scheduler left deaf by an `offline` during a backoff queues its edit before the focus, so the focus's run is what sends it. Queued after, the edit could land once that run had read the queue, and then only its debounce would send it, which the test's fake clock never brings due: over an app's IndexedDB store it failed now and then on how fast the store was, not on the scheduler (skysa-draw's `tests/sync/scheduler.failures.dexie.test.ts`). Taken deaf, the focus is ignored and the test fails as before.
- 7c14e08: The change relay's link stops for the session where the relay cannot be reached from the page: at once where the browser will not open a socket at all, and after six sockets in a row lost before the relay said anything, where it has never been heard in the session (`RELAY_GIVE_UP`). A browser from before CSP Level 3, which refuses a same-origin `wss:` socket under `connect-src 'self'`, or a proxy that takes the upgrade and passes no frames, had the link asking for a ticket every minute for as long as the app was in view. A link that has heard the relay in the session never gives up on a failed socket. Polling goes on as it is.
- Updated dependencies [53af0ab]
  - @skysa/sync@1.2.0
  - @skysa/protocol@1.2.0
  - @skysa/storage@1.2.0

## 1.1.0

### Minor Changes

- af322b2: `ClientDevice` (`@skysa/client/testing`) takes an optional `written(body, id?)`: a document's file as another device of the app writes one holding a body, claiming the id where one is given, as an edit elsewhere of a document this device holds does. The suites that put a document on the remote themselves write it through it. They refuse, naming `written`, a file the app's format would not read as a document (`DocumentFormat.isDocumentText`), and a file from `written` that does not claim the id it was given, where the format's documents claim one.
  
  Without it the body goes on the remote as it is, so an app whose plain text is a document runs the suites as before. An app whose plain text is no document passes `written`. So should one whose documents claim their id in the file, as a header does, so that the suites' edits from elsewhere claim it as its own devices' do.
  
  `describeFailures` and `describeConnection` are the suites that write the remote's documents. The merge test now hands the scheduler a merge whose answer is one fixed document when it is given this device's text and the remote's, and checks that both sides hold that answer afterward. The old test put the synced file and a line more on the remote and merged by lines, which could only be written for plain text. The first-import test now checks that what it imported is held as a document.

### Patch Changes

- Updated dependencies [fb46ba0]
  - @skysa/storage@1.1.0
  - @skysa/sync@1.1.0
  - @skysa/protocol@1.1.0

## 1.0.0

### Major Changes

- bf5f712: The kit's first stable version, made once skysa-notes ran on it in production (its 3.0.0, 2026-11-12). Nothing changed from 0.2.0, so an app on 0.2.0 moves to 1.0.0 without changing anything.
  
  What changes is what the number promises. From 1.0, a minor is a feature an app can take as it is, and only a major asks anything of an app, so a range of `^1.0.0` takes every version an app can take unchanged. Before 1.0, a minor could ask an app to act.

### Patch Changes

- Updated dependencies [bf5f712]
  - @skysa/protocol@1.0.0
  - @skysa/storage@1.0.0
  - @skysa/sync@1.0.0

## 0.2.0

### Minor Changes

- 7986603: `AUTH_MODE` is gone, with the `users` and `identities` tables (skysa-notes#118): every connected account is its own silo, and there was never another way to run.
  
  - **The server** no longer reads `AUTH_MODE`. A deployment that still sets it boots and logs a line asking for it to be removed (`envWarnings`), except for `account-first`, which is still refused at boot. `AppConfig` has no `authMode`.
  - **Migration `0007_drop_sign_in_tables`** drops `identities` and then `users`, which nothing ever read. Apply it as any other: `wrangler d1 migrations apply`, with `migrations_dir` at this package's `migrations/`.
  - **`/api/config`** still sends `authMode: 'storage-first'`, a fixed value, so an app from before this change, which requires it, keeps working.
  - **The client** no longer reads `authMode`: `InstanceConfig` has no such field.
  - **`@skysa/protocol`** no longer exports `AUTH_MODES` or `AuthMode`.

### Patch Changes

- Updated dependencies [7986603]
  - @skysa/protocol@0.2.0
  - @skysa/storage@0.2.0
  - @skysa/sync@0.2.0

## 0.1.0

### Minor Changes

- e9c06c2: The first release: the layers skysa-notes is built on, moved here with their history, as seven packages at one version.

### Patch Changes

- Updated dependencies [e9c06c2]
  - @skysa/protocol@0.1.0
  - @skysa/storage@0.1.0
  - @skysa/sync@0.1.0
