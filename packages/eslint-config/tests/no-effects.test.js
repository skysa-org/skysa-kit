import { plugin } from '../plugin.js';
import { bad, tester, ts } from './tester.js';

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
			"'useEffectEvent' is not used in product code: an effect event only has meaning inside an effect, so outside the controlled module it is an effect under another name, with the same unseen order and stale closures. A callback that must read the latest value without subscribing again is a useLatest-style hook that reads the function its component was last committed with: use the one this repository imports. Import useLatest from @skysa/client.",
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
