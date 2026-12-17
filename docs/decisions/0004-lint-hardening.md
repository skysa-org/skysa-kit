# 0004. Lint hardening

*2026-12-16. Opt-in in `@skysa/eslint-config` until its next major, and on in the kit. A `§` here means a section of [`ARCHITECTURE.md`](../ARCHITECTURE.md).*

Code written by an agent leans on three things that pass review one at a time and rot together: a React effect that runs in an order nobody sees, a timer that waits out a race instead of ending it, and a comment that explains a workaround instead of fixing it.
Asked for: refuse all three in lint, with a message that says what to do instead, so the agent finds the right shape in its own loop rather than in a reviewer's comment.

- **Three rules, in the shared config, as a plugin.**
  `@skysa/eslint-config` exports `plugin` (namespace `skysa`) with `skysa/no-effects`, `skysa/no-timers` and `skysa/no-comments`, so every app built on the kit has them.
  Each is a rule of its own rather than an entry in `no-restricted-syntax`, whose options a repo's block replaces rather than adds to.
  `skysa()` puts their blocks after the repo's own `blocks`, so a repo block that sets one `'off'` changes nothing; only the options under `hardening` exempt a file.
- **Each message is the architecture, not a ban.**
  `no-effects` says to compute a derived value during render, to read an outside store through `useSyncExternalStore`, to handle what the user did in its handler, to reset with a `key`, and otherwise to use the narrow hook the allow-listed module exports.
  For `useEffectEvent` it says that an effect event only has meaning inside an effect, so outside the controlled module it is an effect under another name, and that a callback that must read the latest value without subscribing again is the controlled module's `useLatest`-style hook.
  `no-timers` says to await what says a thing is ready and put the order right, to derive UI state during render, to give a request its deadline with `AbortSignal.timeout(ms)`, and, where time is the feature, to take the clock as a port that a test can drive.
  For a deferral it says the same of the race, and that code that must run once what is running now has finished calls the controlled timer module's `afterThis(callback)`, the one sanctioned deferral.
  Where no module is allow-listed, the repository may import the hook or the clock rather than keep one: with a `hint`, both say to use what it imports and leave the naming to the hint; without one, they say to use what the repository already imports, and only if it has none, to propose the module that would export it.
  An app that imports `useLatest`, `setTimer`, `sleep` and `afterThis` from `@skysa/client` sets no `allow` and gives a hint that names them, so no message sends an agent to write the copy the app dropped.
  `no-comments` says where each kind of comment belongs instead: a name, a type, a test, this document or a record.
- **Opt-in, by key.**
  `skysa({ hardening: { effects, timers, comments } })` switches each rule on by its key.
  Each key takes a `hint`, a nonempty sentence that each of that rule's messages ends with, so an app names its own primitives (`'Use the hooks in src/lib/effects.ts.'`) where the kit's message can only describe them.
  Without one, the message is the rule's own.
  Default-on would fail every app's lint on its next update, which `.changeset/README.md` counts as a major; the default can move to on with the next one.
- **Where effects and timers are refused.**
  In source (`**/src/**/*.{ts,tsx}`, or the `files` a repo gives), outside `*.test.*` files and the repo's allow-list.
  Tests drive clocks from outside and may wait.
  A `tests` folder inside source is built and shipped with it, so it is held to both rules like the rest of source.
  `no-effects` refuses `useEffect`, `useLayoutEffect`, `useInsertionEffect` and `useEffectEvent` from `react`: imported by name, renamed or re-exported; reached as a member of the default or namespace import, of the `default` specifier, of `await import('react')`, of a `const` alias of any of these, or of the global `React`, through a type assertion or `!`; and destructured from any of these in a declaration, an assignment or a default parameter.
  An effect imported or destructured by name is reported at each place it is used, not once where it is bound, so a baseline that counts it per file counts each call: a file that calls it again reports one more problem than its count.
  A use is any read of the binding outside a type, a call, a bare read, a JSX tag, an object shorthand or an `export { … }` included; a `typeof` in a type is not one.
  A binding or a member read such as `React.useEffect` handed straight to another name, by a declaration, an `=`, `??=`, `||=` or `&&=`, or a default value (`const go = useEffect`), is followed, and each use of that name is counted in its place.
  So is one handed over through a type assertion, `!`, a type argument (`useEffect<T>`), the last operand of a comma, an operand of `||`, `&&` or `??`, a branch of `?:`, or `.bind(…)`.
  A binding or member read with no such use is reported once where it is written, and a re-export from `react` is one problem where it is written.
  What is counted is the places in the code that name an effect, not the effects that run: an effect named once inside a wrapper function, an object, an array, a class field or a call's argument and reached through it is one problem however often that is called, so the counting narrows the way around a baseline and does not close it.
  `no-timers` refuses `setTimeout`, `setInterval`, `setImmediate`, `requestAnimationFrame`, `requestIdleCallback` and `queueMicrotask`: as globals, which covers `.call`, `.apply`, `.bind` and `Reflect.apply` on one; as members of `globalThis`, `window`, `self` or `global`, through a type assertion, `satisfies`, `!` or a `const` alias, on the object or on a literal key; read from them by `Reflect.get` or `Reflect.get.call` with the timer's name, and through a `Reflect.get` of one of those objects by a literal key, as `Reflect.get(window, 'window').setTimeout`; destructured from them; and imported, re-exported, `import()`ed or `require`d from `timers` or `timers/promises`.
  It also refuses reading one of those global objects by a key worked out at run time, as `globalThis['set' + 'Timeout']`, `window[name]`, a computed key destructured from one, `Reflect.get(window, key)` or a `Reflect.get` whose target or key is spread, since such a read cannot be shown not to be a timer; the same holds for the global `scheduler`.
  That has a message of its own, because it has no timer's name to give and its first remedy is to name the property, so the lint can judge it; it ends as the timer message does, with the hint.
  A key that is a string or a signed number literal, or a well-known `Symbol` (`globalThis[Symbol.iterator]`, `Symbol.for(…)`, `Symbol(…)`), is not refused, nor is the left side of a plain `=`, a destructuring target, the left side of a `for…of` or `for…in`, or the operand of a `delete`, nor a computed read of any other object.
  A compound or logical assignment, `window[key] ??= f`, reads the property, so it is refused.
  `queueMicrotask` is among them because it is what is reached for once `setTimeout(0)` is refused.
  So are the deferrals reached for next: a `.then`, `.catch` or `.finally` directly on a call of the global `Promise.resolve`; the global `MessageChannel`, constructed, aliased or destructured; and `postTask` and `yield` on the global `scheduler`, reached the same ways as a timer, `Reflect.get(scheduler, 'postTask')` included.
  Awaiting `Promise.resolve(x)`, a `Promise.resolve()` with nothing chained on it, a `MessageChannel` named as a type, and a `scheduler` of the code's own are not refused.
  Clearing a timer, and `AbortSignal.timeout`, are not refused.
  Known gaps, each a deliberate way around rather than one written by habit: a resolved promise held in a name before its `.then`, `import('react').then(...)`, a `let` alias, a value passed through a function, `Reflect` or its `get` held in a name, `Reflect.get.apply`, a property descriptor read with `Object.getOwnPropertyDescriptor` or `Reflect.getOwnPropertyDescriptor`, a rest element destructured from a global object (`const { ...g } = window`), a nested destructuring (`const { window: { setTimeout: later } } = globalThis`, with a literal or a computed key), a global object other than the four (`parent`, `top`, `frames`, `opener`, and `window.top` or `window.parent`), and a `window` declared rather than defined (`declare const window: Window`), which the lint takes for the code's own.
- **The kit's controlled modules.**
  `packages/client/src/effects.ts` is the only module of the kit that calls an effect, and exports only `useLatest`, which reads the value a component was last committed with.
  `packages/client/src/timers.ts` is the only one that calls the platform's timers, and exports `setTimer(callback, ms)`, which returns its cancel, `sleep(ms)` and `afterThis(callback)`.
  `@skysa/client` exports all four from its entry, so an app imports them rather than keeping copies of its own.
  An app's lint does not reach into `node_modules`, so importing them needs no entry in its allow-list; the app's own controlled modules, if it has any, are still the ones it names there.
  Adding to either list is a change to `eslint.config.js`, reviewed as one.
- **What replaced the kit's four effects.**
  `useInstanceConfig` keeps its answer in a store of its own per component, and the request is the subscription of `useSyncExternalStore`, aborted when it ends.
  `useConnectCodeHeldUntil` follows the stored code through `useSyncExternalStore` as well, and arms its expiry timer through `setTimer` inside that subscription.
  It now tells `onLapse` as the store reports the lapse, just before the render that shows it, rather than in the commit after.
  So a code let go of after its end and another held straight after it, in one task, is told as a lapse, where the commit after saw only the second.
- **What a comment may be.**
  `/** JSDoc */` directly on an exported declaration, or on a member of an exported type or class, which ships in the declarations as the API's documentation.
  A directive to a tool, in the form that tool reads and no wider, so that prose cannot pass for one: `eslint-disable` and its `-line` and `-next-line` forms with a comma-separated list of rules and a reason after ` -- `; `eslint-enable`, with or without a list of rules; `eslint` with a rule's setting; `global`, `globals` and `exported` with a comma-separated list of names; `@ts-expect-error` and `@ts-ignore` with their reason after them; and exactly `@ts-check`, `@ts-nocheck`, `prettier-ignore`, `@vite-ignore`, `@__PURE__`, a coverage tool's ignore, a triple-slash reference, `@jsx*`, `@vitest-environment` or `@jest-environment` with one value, and a `webpack*` magic comment with one literal.
  A comment that is nothing but a vendor documentation URL, which is where `CLAUDE.md` asks for the page a provider detail came from.
  In a `.js` file, a JSDoc block of nothing but type tags (`@type`, `@param`, `@returns`, `@typedef`, `@import` and the like), each with its type and name and no prose, which TypeScript reads as types.
  Everything else is refused, tests, scripts and configs included.
  A directive that switches a check off and gives no reason, an `eslint-disable` that names its rules with nothing after ` -- ` or a bare `@ts-expect-error` or `@ts-ignore`, is refused with a message of its own.
- **The comments already here are a baseline that only shrinks.**
  They were not rewritten: `eslint . --suppress-rule skysa/no-comments` wrote them to `eslint-suppressions.json` at the root, as a count per file, which `eslint .` reads.
  The rule reports each line of a refused comment, and a file that reports more lines than its count reports all of them, so a line added to a file, a new comment or one more line of an old one, fails lint.
  A line rewritten in place keeps the count, and is left to review: the count holds how much there is, not what it says.
  Deleting one makes lint fail until `pnpm lint:prune` lowers the count, which is how the baseline goes down.
  `tests/hardening.test.ts` holds it to `skysa/no-comments` alone, to files that are there, and to a total equal to its `CEILING`, so the change that prunes the baseline lowers `CEILING` with it, and the ceiling only comes down.
  A file that moves loses its entry, and its key is renamed by hand.
  The file is left to ESLint's own format, so Prettier ignores it.
- **An inline disable is the one way around.**
  `no-comments` refuses an `eslint-disable` that names a `skysa/` rule, and one that names no rule.
  A blanket block disable silences the reporter itself, so `@skysa/eslint-config` also exports `switchedOff(code, filename)`, which runs the rule with inline config ignored and returns each comment that switches a `skysa/` rule off, or every rule, however it is laid out over lines.
  `tests/hardening.test.ts` runs it over every code file of the kit.
  An app that switches hardening on needs the same test of its own, and without it its baseline does not hold.
  `eslint-suppressions.json` counts problems per rule per file, so a baselined file can drop one of its comments and add a new effect, or any new `skysa/` problem, under `// eslint-disable-next-line skysa/no-effects -- why`.
  `no-comments` reports the directive in place of the comment it replaced, and the new effect is never reported, so no count moves and lint passes.
  Only a test that runs `switchedOff` over the app's files, failing on anything it returns, catches it.
  `noInlineConfig` would close it in ESLint, at the cost of every directive this record keeps.
