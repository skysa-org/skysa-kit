import { plugin } from '../plugin.js';
import { bad, tester, ts } from './tester.js';

const timer = (code, n = 1, extra = {}) => bad(code, 'timer', n, extra);

tester.run('no-timers', plugin.rules['no-timers'], {
	valid: [
		ts('const t: ReturnType<typeof setTimeout> | undefined = undefined;'),
		ts('type T = typeof globalThis.setTimeout; type U = typeof window.requestAnimationFrame;'),
		ts('const setTimeout = (f: () => void, ms: number) => f(); setTimeout(() => {}, 1);'),
		ts('const run = (setTimeout: (f: () => void) => void) => setTimeout(() => {});'),
		ts(
			'const env = { setTimeout: 1 }; env.setTimeout; clock.setInterval(f, 1); vi.setTimeout(1);'
		),
		ts('clearTimeout(id); cancelAnimationFrame(id); AbortSignal.timeout(5);'),
		ts("const names = ['setTimeout']; vi.spyOn(globalThis, 'setTimeout');"),
		ts('const window = { setTimeout: (f: () => void) => f() }; window.setTimeout(() => {});'),
		ts("import type { Timer } from 'node:timers'; import { type Immediate } from 'timers';"),
		ts("export type { Timer } from 'node:timers'; const m = await import('./timers.js');"),
		ts('let g = globalThis; g = other; g.setTimeout(run, 1);'),
		ts(
			'const { clearTimeout, setTimeout: s } = clock; const require = (a: string) => a; require("timers");'
		),
		ts('interface E { setTimeout: (f: () => void) => void; queueMicrotask(): void }'),
	],
	invalid: [
		timer('setTimeout(() => {}, 0);'),
		timer('await new Promise((resolve) => setTimeout(resolve, 50));'),
		timer(
			'setInterval(f, 1); setImmediate(f); requestAnimationFrame(f); requestIdleCallback(f); queueMicrotask(f);',
			5
		),
		timer('const later = setTimeout; const wait = (w = requestAnimationFrame) => w;', 2),
		timer(
			'globalThis.setTimeout(f, 1); window.setTimeout(f, 1); self.setInterval(f, 1); global.setImmediate(f);',
			4
		),
		timer(
			"globalThis['setTimeout'](f, 1); window?.requestAnimationFrame?.(f); globalThis.window.queueMicrotask(f);",
			3
		),
		timer('window.requestIdleCallback!(f); const { x } = { x: window.setTimeout };', 2),
		timer("import { setTimeout as sleep } from 'node:timers/promises';"),
		timer("import timers from 'node:timers';"),
		timer('const f = () => { const g = () => setTimeout(() => {}, 1); };'),
		timer('setTimeout(f, 1);', 1, { languageOptions: { globals: { setTimeout: 'readonly' } } }),
		timer('const { setTimeout: later } = globalThis; later(run, 50);'),
		timer('const { setTimeout } = window; setTimeout(run, 50);'),
		timer("const { ['requestAnimationFrame']: frame } = self;"),
		timer('let later; ({ setTimeout: later } = globalThis);'),
		timer('const f = ({ setInterval } = window) => setInterval;'),
		timer('(globalThis as unknown as Idle).requestIdleCallback(run);'),
		timer('(window as Window).requestAnimationFrame(run); (<any>window).setTimeout(run);', 2, {
			filename: 'src/a.ts',
		}),
		timer('(globalThis satisfies object).setTimeout(run, 1);'),
		timer('const g = globalThis; g.setTimeout(run, 1); const w = g; w.queueMicrotask(run);', 2),
		timer("export { setTimeout } from 'node:timers/promises';"),
		timer("export * from 'node:timers';"),
		timer("const t = await import('node:timers/promises'); const u = require('timers');", 2),
		timer("import 'node:timers'; import { type Timer, setTimeout as s } from 'timers';", 2),
	],
});
