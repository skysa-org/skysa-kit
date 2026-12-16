import { plugin } from '../plugin.js';
import { bad, tester, ts } from './tester.js';

const effect = (code, n = 1) => bad(code, 'effect', n);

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
		ts("import { useEffectEvent } from 'react';"),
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
	],
});
