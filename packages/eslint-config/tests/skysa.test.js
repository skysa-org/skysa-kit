import { join } from 'node:path';

import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

import { skysa } from '../index.js';

const root = join(import.meta.dirname, '..');
const react = { files: ['**/*.tsx'], version: '19.2' };

const hardening = {
	effects: { allow: ['packages/a/src/effects.ts'] },
	timers: { allow: ['packages/a/src/timers.ts'] },
	comments: {},
};

const rulesFor = async (options, path) => {
	const eslint = new ESLint({
		cwd: root,
		overrideConfigFile: true,
		overrideConfig: skysa({ root, react, ...options }),
	});
	const config = await eslint.calculateConfigForFile(path);
	return Object.fromEntries(
		Object.entries(config?.rules ?? {}).filter(([name]) => name.startsWith('skysa/'))
	);
};

const severity = (entry) => (Array.isArray(entry) ? entry[0] : entry);

describe('skysa()', () => {
	it('switches on no skysa rule without hardening', async () => {
		expect(await rulesFor({}, 'packages/a/src/b.ts')).toEqual({});
		expect(await rulesFor({}, 'scripts/x.mjs')).toEqual({});
	});

	it('holds source to each rule it is given', async () => {
		const rules = await rulesFor({ hardening }, 'packages/a/src/b.tsx');
		expect(severity(rules['skysa/no-effects'])).toBe(2);
		expect(severity(rules['skysa/no-timers'])).toBe(2);
		expect(severity(rules['skysa/no-comments'])).toBe(2);
	});

	it('switches on only the rules named', async () => {
		const rules = await rulesFor({ hardening: { timers: {} } }, 'packages/a/src/b.ts');
		expect(Object.keys(rules)).toEqual(['skysa/no-timers']);
		expect(rules['skysa/no-timers'][1]).toEqual({ allowed: [] });
	});

	it('exempts the allow-listed modules from their own rule only', async () => {
		const effects = await rulesFor({ hardening }, 'packages/a/src/effects.ts');
		expect(effects['skysa/no-effects']).toBeUndefined();
		expect(severity(effects['skysa/no-timers'])).toBe(2);
		const timers = await rulesFor({ hardening }, 'packages/a/src/timers.ts');
		expect(timers['skysa/no-timers']).toBeUndefined();
		expect(severity(timers['skysa/no-effects'])).toBe(2);
	});

	it('names the allow-list in the rule options', async () => {
		const rules = await rulesFor({ hardening }, 'packages/a/src/b.ts');
		expect(rules['skysa/no-effects'][1]).toEqual({ allowed: ['packages/a/src/effects.ts'] });
		expect(rules['skysa/no-timers'][1]).toEqual({ allowed: ['packages/a/src/timers.ts'] });
	});

	it('leaves tests to their clocks, but not to their comments', async () => {
		const paths = ['packages/a/tests/b.test.ts', 'packages/a/src/b.test.tsx'];
		const all = await Promise.all(paths.map((path) => rulesFor({ hardening }, path)));
		all.forEach((rules) => {
			expect(rules['skysa/no-effects']).toBeUndefined();
			expect(rules['skysa/no-timers']).toBeUndefined();
			expect(severity(rules['skysa/no-comments'])).toBe(2);
		});
	});

	it('holds a tests folder in source to effects and timers, since it is built and shipped', async () => {
		const rules = await rulesFor({ hardening }, 'packages/a/src/x/tests/helper.ts');
		expect(severity(rules['skysa/no-effects'])).toBe(2);
		expect(severity(rules['skysa/no-timers'])).toBe(2);
	});

	it('takes the effect and timer rules the files they hold', async () => {
		const files = ['app/**/*.{ts,tsx,js,jsx,mts}'];
		const options = { hardening: { effects: { files }, timers: { files } } };
		const rules = await rulesFor(options, 'app/x.mts');
		expect(severity(rules['skysa/no-effects'])).toBe(2);
		expect(severity(rules['skysa/no-timers'])).toBe(2);
		expect(await rulesFor(options, 'packages/a/src/b.ts')).toEqual({});
	});

	it('keeps each rule on where a block of the repo switches it off', async () => {
		const blocks = [
			{
				files: ['**/*'],
				rules: {
					'skysa/no-effects': 'off',
					'skysa/no-timers': 'off',
					'skysa/no-comments': 'off',
				},
			},
		];
		const rules = await rulesFor({ hardening, blocks }, 'packages/a/src/b.ts');
		expect(severity(rules['skysa/no-effects'])).toBe(2);
		expect(severity(rules['skysa/no-timers'])).toBe(2);
		expect(severity(rules['skysa/no-comments'])).toBe(2);
	});

	it('reads comments in scripts and configs too', async () => {
		const scripts = await rulesFor({ hardening }, 'scripts/x.mjs');
		expect(severity(scripts['skysa/no-comments'])).toBe(2);
		expect(scripts['skysa/no-timers']).toBeUndefined();
		const configs = await rulesFor({ hardening }, 'vitest.config.js');
		expect(severity(configs['skysa/no-comments'])).toBe(2);
	});

	it('takes the comment rule its files, ignores and directives', async () => {
		const comments = { files: ['src/**/*.ts'], ignores: ['src/gen/**'], directives: ['^x:'] };
		const options = { hardening: { comments } };
		const kept = await rulesFor(options, 'src/b.ts');
		expect(kept['skysa/no-comments'][1]).toEqual({ directives: ['^x:'] });
		expect(await rulesFor(options, 'src/gen/b.ts')).toEqual({});
		expect(await rulesFor(options, 'scripts/x.mjs')).toEqual({});
	});
});
