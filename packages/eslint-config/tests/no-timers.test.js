import { plugin } from '../plugin.js';
import { bad, tester, ts } from './tester.js';

const timer = (code, n = 1, extra = {}) => bad(code, 'timer', n, extra);
const dynamic = (code, n = 1, extra = {}) => bad(code, 'dynamic', n, extra);
const deferral = (code, n = 1, extra = {}) => bad(code, 'deferral', n, extra);
const HINT = 'Use the clock in src/lib/timers.ts.';
const KIT = 'Import setTimer, sleep or afterThis from @skysa/client.';
const ending = (code, pattern, options = []) => ({
	code,
	filename: 'src/a.tsx',
	options,
	errors: [{ message: pattern }],
});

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
		ts('const a = await Promise.resolve(x); const b = Promise.resolve(); return b;'),
		ts('const p = Promise.resolve(1); p.then(f); Promise.all([a]).then(f); load().then(f);'),
		ts(
			'const Promise = { resolve: () => ({ then: (f: () => void) => f() }) };\nPromise.resolve().then(f);'
		),
		ts('Promise.reject(e).catch(f); const r = Promise.resolve; type T = Promise<void>;'),
		ts(
			'const scheduler = { postTask: (f: () => void) => f() };\nscheduler.postTask(f); scheduler.yield;'
		),
		ts("import { scheduler } from './scheduler.js'; scheduler.postTask(f);"),
		ts('const run = (scheduler: Queue) => scheduler.yield();'),
		ts(
			'let c: MessageChannel | undefined; let p: MessagePort; type C = typeof MessageChannel;'
		),
		ts('const MessageChannel = class {}; new MessageChannel();'),
		ts('const s = { scheduler: 1 }; s.scheduler; other.scheduler.postTask(f);'),
		ts(
			"import { scheduler, Promise } from './mine.js';\n@dec(scheduler.postTask(f)) class D {}\n@dec(Promise.resolve().then(f)) class E {}"
		),
		ts(
			'const { scheduler } = queue; scheduler.postTask(f); const { Promise: P } = lib; P.resolve().then(f);'
		),
		ts(
			"globalThis[Symbol.iterator]; window[Symbol.for('x')]; self[Symbol('y')]; window[0]; globalThis['document'];"
		),
		ts('const env: Record<string, number> = {}; env[key]; clock[`set${name}`]; frames[i];'),
		ts("type T = (typeof globalThis)['setTimeout']; type U = Window[typeof key];"),
		ts('const window = { [key]: 1 }; window[key]; const { [key]: v } = other;'),
		ts('window[key] = value; delete globalThis[key];'),
		ts(
			"Reflect.get(globalThis, 'document'); Reflect.get(store, key); Reflect.get(window, Symbol.iterator);"
		),
		ts(
			"const Reflect = { get: (o: object, k: string) => k }; Reflect.get(window, 'setTimeout');"
		),
		ts("Reflect.has(window, 'setTimeout'); Object.keys(window);"),
		ts(
			"window['document' as string]; globalThis[('location')!]; const { ['document' as string]: d } = window;"
		),
		ts('[window[key]] = values; ({ a: window[key] } = source); [...globalThis[key]] = rest;'),
		ts('[window[key] = 1] = values; for (window[key] of values); window[-1]; window[+2];'),
		ts(
			"Reflect.get(window, 'document').title; Reflect.get(store, 'scheduler').postTask(f); Reflect.get(scheduler, 'other');"
		),
		ts('Reflect.get.call(Reflect, store, key); Reflect.get(store, ...keys);'),
		ts('globalThis[Symbol.asyncIterator]; window[Symbol.toStringTag];'),
		ts("const scheduler = { a: 1 }; scheduler[key]; Reflect.get(scheduler, 'postTask');"),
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
		deferral('Promise.resolve().then(run);'),
		deferral('void Promise.resolve(x).then(run).catch(f);'),
		deferral(
			'Promise.resolve().catch(f); Promise.resolve().finally(f); Promise.resolve()?.then(f);',
			3
		),
		deferral("globalThis.Promise.resolve().then(f); window.Promise['resolve']().then(f);", 2),
		deferral('const P = Promise; P.resolve().then(f); (Promise.resolve() as any).then(f);', 2),
		deferral('const channel = new MessageChannel(); channel.port1.onmessage = run;'),
		deferral('new window.MessageChannel(); new globalThis.MessageChannel();', 2),
		deferral('const C = MessageChannel; const { MessageChannel: D } = self;', 2),
		deferral('scheduler.postTask(run); await scheduler.yield();', 2),
		deferral(
			"globalThis.scheduler.postTask(run); window.scheduler.yield(); self.scheduler['postTask'](run);",
			3
		),
		deferral('const s = scheduler; s.postTask(run); (scheduler as any).yield();', 2),
		deferral('const { postTask, yield: later } = scheduler;', 2),
		deferral('const { scheduler } = globalThis; scheduler.postTask(f);'),
		deferral('const { Promise: P } = window; P.resolve().then(f);'),
		deferral('const { scheduler: s = other } = self; const t = s; t.yield();'),
		deferral('@dec(scheduler.postTask(f)) class D {}'),
		dynamic(
			"globalThis['set' + 'Timeout'](run, 1); window[name](run); self[`set${kind}`](run);",
			3
		),
		dynamic(
			'(globalThis as any)[key](run); const g = globalThis; g[key](run); window?.[key]?.(run);',
			3
		),
		dynamic('globalThis.window[key](run); const { [key]: later } = self;', 2),
		timer(
			'window.setTimeout.call(window, run, 1); globalThis.setTimeout.apply(null, [run, 1]);',
			2
		),
		timer('const later = window.setTimeout.bind(window); setTimeout.call(null, run, 1);', 2),
		timer(
			"Reflect.get(globalThis, 'setTimeout')(run, 1); Reflect.get(window, `queueMicrotask`)(run);",
			2
		),
		timer("(Reflect.get(self as any, 'setInterval') as Interval)(run, 1);"),
		timer(
			'Reflect.apply(setTimeout, globalThis, [run, 1]); Reflect.apply(window.setTimeout, window, [run]);',
			2
		),
		deferral("new (Reflect.get(window, 'MessageChannel'))();"),
		dynamic('Reflect.get(globalThis, key)(run); Reflect.get(window, ...keys);', 2),
		dynamic("globalThis.Reflect.get(self, 'set' + name)(run);"),
		timer(
			"window['setTimeout' as string](run, 1); globalThis['setTimeout' as const](run, 1); window[('setTimeout')!](run, 1);",
			3
		),
		timer(
			"window['setTimeout' satisfies string](run, 1); const { ['setTimeout' as string]: later } = window;",
			2
		),
		deferral("new window['MessageChannel' as string]();"),
		dynamic(
			'(window[name] ??= noop)(run, 1); const later = (globalThis[key] ||= fallback); window[key] += 1;',
			3
		),
		dynamic('window[key] &&= f; scheduler[key](run); globalThis.scheduler[name](run);', 3),
		timer("Reflect.get(window, 'window').setTimeout(run, 1);"),
		timer("Reflect.get.call(Reflect, window, 'setTimeout')(run, 1);"),
		deferral(
			"Reflect.get(globalThis, 'scheduler').postTask(run); Reflect.get(scheduler, 'postTask')(run);",
			2
		),
		deferral("Reflect.get(window, 'Promise').resolve().then(f);"),
		dynamic("Reflect.get(...[window, 'setTimeout'])(run, 1); Reflect.get(scheduler, key);", 2),
		dynamic("(Symbol as any).t = 'setTimeout'; window[(Symbol as any).t](run, 1);"),
		ending(
			'window[key](run);',
			/^'window\[key\]' reads a global object by a key worked out at run time.* \(src\/timers\.ts\): build the port on what it exports\. Use the clock in src\/lib\/timers\.ts\.$/u,
			[{ allowed: ['src/timers.ts'], hint: HINT }]
		),
		ending(
			'Reflect.get(window, key);',
			/in eslint\.config\.js, rather than calling one here\.$/u
		),
		ending('setTimeout(f, 1);', /in eslint\.config\.js, rather than calling one here\.$/u),
		ending(
			'setTimeout(f, 1);',
			/\(src\/timers\.ts\): build the port on what it exports\. Use the clock in src\/lib\/timers\.ts\.$/u,
			[{ allowed: ['src/timers.ts'], hint: HINT }]
		),
		ending(
			'Promise.resolve().then(f);',
			/^'Promise\.resolve\(\)\.then' is a deferral.* afterThis\(callback\), the one sanctioned deferral\. Only the controlled timer module calls the platform's timers \(src\/timers\.ts\): build the port on what it exports\. Use the clock in src\/lib\/timers\.ts\.$/u,
			[{ allowed: ['src/timers.ts'], hint: HINT }]
		),
		ending(
			'Promise.resolve().then(f);',
			"'Promise.resolve().then' is a deferral, and is not called in product code: it runs the rest later, which patches a race the way a timer does and leaves it there. Await the promise, the event or the store change that says the thing is ready, and put right the order things happen in. Code that must run once what is running now has finished calls the afterThis(callback) of the clock this repository imports, the one sanctioned deferral. Import setTimer, sleep or afterThis from @skysa/client.",
			[{ hint: KIT }]
		),
		ending(
			'setTimeout(f, 1);',
			/ No module of this repository may call a timer: if time is the feature, build the port on the clock it imports\. Import setTimer, sleep or afterThis from @skysa\/client\.$/u,
			[{ hint: KIT }]
		),
		ending(
			'window[key](run);',
			/ build the port on the clock it imports\. Import setTimer, sleep or afterThis from @skysa\/client\.$/u,
			[{ hint: KIT }]
		),
		ending(
			'setTimeout(f, 1);',
			/ build the port on the clock this repository already imports, and only if it has none, say so and propose the controlled timer module /u
		),
		ending(
			'Promise.resolve().then(f);',
			/ the afterThis\(callback\) of the clock this repository already imports, the one sanctioned deferral; only if it has none, say so and propose /u
		),
	],
});
