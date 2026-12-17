import { plugin } from '../plugin.js';
import { bad, plain, tester, ts } from './tester.js';

const effect = (code, n = 1) => bad(code, 'effect', n);
const event = (code, n = 1) => bad(code, 'effectEvent', n);
const HINT = 'Use the hooks in src/lib/effects.ts.';
const ending = (code, pattern, options = []) => ({
	code,
	filename: 'src/a.tsx',
	options,
	errors: [{ message: pattern }],
});

tester.run('no-effects', plugin.rules['no-effects'], {
	valid: [
		ts("import { useState, useSyncExternalStore } from 'react';"),
		ts("import type { useEffect } from 'react';"),
		ts("import { type useEffect } from 'react';"),
		ts("import { useEffect } from './mine.js'; useEffect(() => {});"),
		ts('const useEffect = (f: () => void) => f(); useEffect(() => {});'),
		ts("import React from 'react'; React.useState(0); type T = typeof React.useEffect;"),
		ts("import * as R from 'react'; const x = { useEffect: 1 }; x.useEffect; R.useMemo;"),
		ts('const React = { useEffect: (f: () => void) => f() }; React.useEffect(() => {});'),
		ts("import { useEffectEvent } from './mine.js'; useEffectEvent(() => {});"),
		ts('const React = { useEffectEvent: (f: () => void) => f }; React.useEffectEvent(f);'),
		ts("import type { useEffectEvent } from 'react';"),
		ts("import React from 'react'; type T = typeof React.useEffectEvent;"),
		ts("import { useState as R } from 'react'; R.useEffect; const S = R; S.useEffect;"),
		ts("const m = await import('./mine.js'); m.useEffect(() => {}); const { useEffect } = m;"),
	],
	invalid: [
		effect("import { useEffect } from 'react'; useEffect(() => {}, []);"),
		effect("import { useEffect as run, useLayoutEffect, useInsertionEffect } from 'react';", 3),
		effect("import React from 'react'; React.useEffect(() => {});"),
		effect(
			"import * as R from 'react'; R.useLayoutEffect(() => {}); const f = R['useEffect']; R[`useInsertionEffect`];",
			3
		),
		effect('React.useEffect(() => {});'),
		effect(
			"import React from 'react'; const { useEffect, useLayoutEffect: later, useState } = React;",
			2
		),
		effect("export { useEffect as useMount } from 'react';"),
		effect("export * from 'react';"),
		effect("import React from 'react'; React?.useEffect?.(() => {});"),
		effect("import { default as R } from 'react'; R.useEffect(() => {});"),
		effect("import React from 'react'; const R = React; R.useEffect(() => {});"),
		effect(
			"const { useEffect } = await import('react'); const R = await import('react'); R.useLayoutEffect;",
			2
		),
		effect('(React as any).useEffect(() => {}); React!.useLayoutEffect(() => {});', 2),
		effect("import * as R from 'react'; (R satisfies object).useInsertionEffect;"),
		effect("import React from 'react'; const f = ({ useEffect } = React) => useEffect;"),
		effect("import React from 'react'; let e; ({ useEffect: e } = React);"),
		event("import { useEffectEvent } from 'react'; const onTick = useEffectEvent(() => {});"),
		event("import { useEffectEvent as latest } from 'react';"),
		event("import React from 'react'; React.useEffectEvent(() => {});"),
		event('React.useEffectEvent(() => {}); React?.useEffectEvent?.(f);', 2),
		event("import * as R from 'react'; R['useEffectEvent']; (R as any).useEffectEvent;", 2),
		event("import React from 'react'; const R = React; const { useEffectEvent } = R;"),
		event("const { useEffectEvent } = await import('react');"),
		event("export { useEffectEvent } from 'react';"),
		event("import React from 'react'; const f = ({ useEffectEvent: e } = React) => e;"),
		effect(
			"import { useEffect } from 'react'; useEffect(() => {}); useEffect(() => {}, []);",
			2
		),
		effect("import { useEffect as run } from 'react'; run(a); run(b); run(c);", 3),
		effect("import { useEffect } from 'react'; type T = typeof useEffect;"),
		effect("import { useEffect } from 'react'; type T = typeof useEffect; useEffect(f);"),
		effect(
			"import { useEffect } from 'react'; type T = ReturnType<typeof useEffect.call>; useEffect(f);"
		),
		effect("import { useEffect } from 'react'; export type { useEffect };"),
		effect("import { useEffect } from 'react'; export { type useEffect };"),
		effect(
			"import { useEffect } from 'react'; { const useEffect = (f: () => void) => f(); useEffect(f); } useEffect(g);"
		),
		effect(
			"import { useEffect } from 'react'; const C = () => { const useEffect = g; useEffect(); }; useEffect(f);"
		),
		effect("import { useEffect } from 'react'; const go = useEffect; go(a); go(b);", 2),
		effect("import { useEffect } from 'react'; const go = useEffect;"),
		effect("import { useEffect } from 'react'; const go = useEffect as any; go(a); go!(b);", 2),
		effect("import { useEffect } from 'react'; let go; go = useEffect; go(a); go(b);", 2),
		effect("import { useEffect } from 'react'; go = useEffect; go(a); go(b);"),
		effect(
			"import { useEffect } from 'react'; function f(go = useEffect) { go(a); go(b); }",
			2
		),
		effect("import { useEffect } from 'react'; const { x = useEffect } = o; x(a); x(b);", 2),
		effect(
			"import { useEffect } from 'react'; const a = useEffect; const b = a; b(f); b(g);",
			2
		),
		effect("import { useEffect } from 'react'; let a = useEffect; let b = a; a = b; b(f);", 2),
		effect("import { useEffect } from 'react'; const o = { useEffect }; wrap(useEffect);", 2),
		effect(
			"import { useEffect } from 'react'; void useEffect; if (typeof useEffect === 'function') {}",
			2
		),
		effect(
			"import { useEffect } from 'react'; export { useEffect }; export default useEffect;",
			2
		),
		effect(
			"import { useEffect } from 'react'; export { useEffect }; export { useEffect as m };",
			2
		),
		effect(
			"import { useEffect as Run } from 'react'; const a = <Run />; const b = { Run };",
			2
		),
		effect("import { useEffect as E } from 'react'; const x = E<number>; E(f);", 2),
		effect(
			"import { useEffect } from 'react'; const f = () => useEffect(a); const g = () => useEffect(b);",
			2
		),
		effect("import React, { useEffect } from 'react'; useEffect(a); React.useEffect(b);", 2),
		effect(
			"import { useEffect, useLayoutEffect } from 'react'; useEffect(f); useEffect(g);",
			3
		),
		effect(
			"import { useEffect } from 'react'; import { useEffect as again } from 'react'; useEffect(f); again(g);",
			2
		),
		effect(
			"import React from 'react'; const { useEffect, useLayoutEffect: later } = React; useEffect(a); later(b); later(c);",
			3
		),
		effect(
			"import React from 'react'; function C() { const { useEffect } = React; useEffect(a); useEffect(b); }",
			2
		),
		effect(
			"import React from 'react'; const { useEffect = () => {} } = React; useEffect(); useEffect();",
			2
		),
		effect("import React from 'react'; const { useEffect: e = noop } = React; e(a); e(b);", 2),
		effect(
			"import React from 'react'; const f = ({ useEffect } = React) => useEffect(a) + useEffect(b);",
			2
		),
		effect("import React from 'react'; function g({ useEffect } = React) { useEffect(a); }"),
		effect("import React from 'react'; let e; ({ useEffect: e } = React); e(a); e(b);", 2),
		effect("import React from 'react'; ({ useEffect: e } = React); e(a); e(b);"),
		effect(
			"import React from 'react'; let e; ({ useEffect: e } = React); ({ useLayoutEffect: e } = React); e(a);"
		),
		effect("const { useEffect } = await import('react'); useEffect(a); useEffect(b);", 2),
		effect(
			"const { useLayoutEffect } = await import('react'); useLayoutEffect(a); useLayoutEffect(b);",
			2
		),
		effect("import React from 'react'; const { useEffect: { length } } = React; length;"),
		effect(
			"import React from 'react'; const { useEffect: { call } } = React; call(f); call(g);"
		),
		effect("import React from 'react'; const o = {}; ({ useEffect: o.e } = React); o.e(f);"),
		effect(
			"import React from 'react'; const { useEffect: g } = React; const h = g; h(a); h(b);",
			2
		),
		effect("export { useEffect } from 'react';"),
		effect("import React from 'react'; const e = React.useEffect; e(f); e(f); e(f);", 3),
		effect("import * as R from 'react'; const e = R['useEffect']; e(f); e(f);", 2),
		effect("const e = (await import('react')).useEffect; e(f); e(f);", 2),
		effect("import React from 'react'; let e; e = React.useLayoutEffect!; e(f); e(f);", 2),
		effect("import React from 'react'; const e = React.useEffect;"),
		effect(
			"import { useEffect } from 'react'; const h = useEffect<number>; h(f); h(f); h(f);",
			3
		),
		effect("import { useEffect } from 'react'; let e; e ??= useEffect; e(f); e(f); e(f);", 3),
		effect("import { useEffect } from 'react'; let e; e ||= useEffect; e(f); e(f); e(f);", 3),
		effect("import { useEffect } from 'react'; let e; e &&= useEffect; e(f); e(f); e(f);", 3),
		effect("import { useEffect } from 'react'; const e = (0, useEffect); e(f); e(f); e(f);", 3),
		effect("import { useEffect } from 'react'; const e = useEffect || g; e(f); e(f); e(f);", 3),
		effect("import { useEffect } from 'react'; const e = g ?? useEffect; e(f); e(f); e(f);", 3),
		effect(
			"import { useEffect } from 'react'; const e = useEffect.bind(null); e(f); e(f); e(f);",
			3
		),
		effect(
			"import { useEffect } from 'react'; const e = c ? useEffect : useEffect; e(f); e(f); e(f);",
			3
		),
		effect(
			"import { useEffect, useLayoutEffect } from 'react'; const e = c ? useEffect : useLayoutEffect; e(f); e(f);",
			2
		),
		effect("import { useEffect } from 'react'; const e = useEffect ? a : b; e(f); e(f);"),
		effect("import { useEffect } from 'react'; const e = c ? useEffect : g;"),
		event(
			"import React from 'react'; const latest = React.useEffectEvent; latest(f); latest(g);",
			2
		),
		event(
			"import { useEffectEvent as latest } from 'react'; const a = latest(f); const b = latest(g);",
			2
		),
		event(
			"import React from 'react'; const { useEffectEvent } = React; useEffectEvent(f); useEffectEvent(g);",
			2
		),
		{
			code: "import { useEffect } from 'react';\nuseEffect(f);\nuseEffect(g);",
			filename: 'src/a.tsx',
			errors: [
				{ messageId: 'effect', line: 2, column: 1 },
				{ messageId: 'effect', line: 3, column: 1 },
			],
		},
		{
			code: "import { useEffect } from 'react';\nconst go = useEffect;\ngo(f);\ngo(g);",
			filename: 'src/a.tsx',
			errors: [
				{ messageId: 'effect', line: 3 },
				{ messageId: 'effect', line: 4 },
			],
		},
		{
			code: "import React from 'react';\nconst { useEffectEvent: latest } = React;\nlatest(f);",
			filename: 'src/a.tsx',
			errors: [{ messageId: 'effectEvent', line: 3 }],
		},
		{
			code: "import { useEffect } from 'react';\ntype T = typeof useEffect;",
			filename: 'src/a.tsx',
			errors: [{ messageId: 'effect', line: 1, column: 10 }],
		},
		ending(
			"import { useEffect } from 'react';",
			/use a hook this repository already imports, and only if none fits, say so and propose .* in eslint\.config\.js, rather than writing an effect here\.$/u
		),
		ending(
			"import { useEffect } from 'react';",
			/\(src\/effects\.ts\): use what it exports\. Use the hooks in src\/lib\/effects\.ts\.$/u,
			[{ allowed: ['src/effects.ts'], hint: HINT }]
		),
		ending(
			"import { useEffectEvent } from 'react';",
			/^'useEffectEvent' .* an effect under another name.* what the controlled module exports for it, a useLatest-style hook .* \(src\/effects\.ts\): use what it exports\. Use the hooks in src\/lib\/effects\.ts\.$/u,
			[{ allowed: ['src/effects.ts'], hint: HINT }]
		),
		ending(
			"import { useEffectEvent } from 'react';",
			"'useEffectEvent' is not used in product code: an effect event only has meaning inside an effect, so outside the controlled module it is an effect under another name, with the same unseen order and stale closures. A callback that must read the latest value without subscribing again is a useLatest-style hook that reads the value its component was last committed with: use the one this repository imports. Import useLatest from @skysa/client.",
			[{ hint: 'Import useLatest from @skysa/client.' }]
		),
		ending(
			"import { useEffect } from 'react';",
			/ No module of this repository may call an effect: if nothing here fits, use a hook it imports\. Import useLatest from @skysa\/client\.$/u,
			[{ hint: 'Import useLatest from @skysa/client.' }]
		),
		ending(
			"import { useEffectEvent } from 'react';",
			/ committed with: use the one this repository already imports, and only if it has none, say so and propose a module /u
		),
	],
});

plain.run('no-effects without the TypeScript parser', plugin.rules['no-effects'], {
	valid: [{ code: "import { useState } from 'react'; useState(0);", filename: 'src/a.js' }],
	invalid: [
		{
			code: "import { useEffect } from 'react';\nuseEffect(f);\nuseEffect(g);",
			filename: 'src/a.js',
			errors: [
				{ messageId: 'effect', line: 2, column: 1 },
				{ messageId: 'effect', line: 3, column: 1 },
			],
		},
		{
			code: "import React from 'react';\nconst { useLayoutEffect: later } = React;\nconst go = React.useEffect;\nlater(a);\ngo(b);\ngo(c);",
			filename: 'src/a.jsx',
			errors: [
				{ messageId: 'effect', line: 4 },
				{ messageId: 'effect', line: 5 },
				{ messageId: 'effect', line: 6 },
			],
		},
		{
			code: "import { useEffect } from 'react';",
			filename: 'src/a.js',
			errors: [{ messageId: 'effect', line: 1, column: 10 }],
		},
	],
});
