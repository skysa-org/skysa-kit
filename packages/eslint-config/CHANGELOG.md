# @skysa/eslint-config

## 1.2.0

### Minor Changes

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

## 1.1.0

No changes in this release.

## 1.0.0

### Major Changes

- bf5f712: The kit's first stable version, made once skysa-notes ran on it in production (its 3.0.0, 2026-11-12). Nothing changed from 0.2.0, so an app on 0.2.0 moves to 1.0.0 without changing anything.
  
  What changes is what the number promises. From 1.0, a minor is a feature an app can take as it is, and only a major asks anything of an app, so a range of `^1.0.0` takes every version an app can take unchanged. Before 1.0, a minor could ask an app to act.

## 0.2.0

No changes in this release.

## 0.1.0

### Minor Changes

- e9c06c2: The first release: the layers skysa-notes is built on, moved here with their history, as seven packages at one version.
