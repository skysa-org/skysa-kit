import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

import { plugin, skysa } from '../index.js';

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
	it('registers a plugin named and versioned as the package, which keys the cache', () => {
		const { name, version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
		expect(plugin.meta).toEqual({ name, version });
	});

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

	it('lints no file by default that it would not lint without the comment rule', async () => {
		const paths = ['x.ts', 'x.tsx', 'x.js', 'x.mjs', 'x.cjs', 'x.jsx', 'x.mts', 'x.cts'];
		const linted = (options) =>
			Promise.all(
				paths.map(async (path) => {
					const eslint = new ESLint({
						cwd: root,
						overrideConfigFile: true,
						overrideConfig: skysa({ root, react, ...options }),
					});
					return [path, (await eslint.calculateConfigForFile(path)) !== undefined];
				})
			);
		expect(await linted({ hardening: { comments: {} } })).toEqual(await linted({}));
	});

	it('takes the comment rule its files, ignores and directives', async () => {
		const comments = { files: ['src/**/*.ts'], ignores: ['src/gen/**'], directives: ['^x:'] };
		const options = { hardening: { comments } };
		const kept = await rulesFor(options, 'src/b.ts');
		expect(kept['skysa/no-comments'][1]).toEqual({ directives: ['^x:'] });
		expect(await rulesFor(options, 'src/gen/b.ts')).toEqual({});
		expect(await rulesFor(options, 'scripts/x.mjs')).toEqual({});
	});

	it('hands each rule its hint, and no hint where none is given', async () => {
		const hinted = {
			effects: { allow: ['src/effects.ts'], hint: 'Use the hooks in src/effects.ts.' },
			timers: { hint: 'Use the clock in src/timers.ts.' },
			comments: { hint: 'Record why in docs/decisions/.' },
		};
		const rules = await rulesFor({ hardening: hinted }, 'packages/a/src/b.ts');
		expect(rules['skysa/no-effects'][1]).toEqual({
			allowed: ['src/effects.ts'],
			hint: 'Use the hooks in src/effects.ts.',
		});
		expect(rules['skysa/no-timers'][1]).toEqual({
			allowed: [],
			hint: 'Use the clock in src/timers.ts.',
		});
		expect(rules['skysa/no-comments'][1]).toEqual({
			directives: [],
			hint: 'Record why in docs/decisions/.',
		});
		const plain = await rulesFor({ hardening }, 'packages/a/src/b.ts');
		expect(Object.values(plain).map((entry) => entry[1])).not.toContainEqual(
			expect.objectContaining({ hint: expect.anything() })
		);
	});

	it('ends each message with the hint it is given, through to the lint', async () => {
		const files = ['app/**/*.js'];
		const effects = { files, hint: 'Use the hooks in src/lib/effects.ts.' };
		const timers = { files, hint: 'Use the clock in src/lib/timers.ts.' };
		const comments = { files, hint: 'Record why in docs/decisions/.' };
		const lint = async (hardening) => {
			const eslint = new ESLint({
				cwd: root,
				overrideConfigFile: true,
				overrideConfig: skysa({ root, hardening }),
			});
			const [result] = await eslint.lintText(
				"// Why.\nimport { useEffect } from 'react';\nsetTimeout(useEffect, 1);\n",
				{ filePath: join(root, 'app/x.js') }
			);
			return Object.fromEntries(
				result.messages.map(({ ruleId, message }) => [ruleId, message])
			);
		};
		const hinted = await lint({ effects, timers, comments });
		expect(hinted['skysa/no-effects']).toMatch(/\. Use the hooks in src\/lib\/effects\.ts\.$/u);
		expect(hinted['skysa/no-timers']).toMatch(/\. Use the clock in src\/lib\/timers\.ts\.$/u);
		expect(hinted['skysa/no-comments']).toMatch(/URL\. Record why in docs\/decisions\/\.$/u);
		const plain = await lint({ effects: { files }, timers: { files }, comments: { files } });
		expect(plain['skysa/no-effects']).toMatch(/rather than writing an effect here\.$/u);
		expect(plain['skysa/no-timers']).toMatch(/rather than calling one here\.$/u);
		expect(plain['skysa/no-comments']).toMatch(/vendor documentation URL\.$/u);
	});

	it('refuses an empty hint rather than ending each message with a space', async () => {
		const files = ['app/**/*.js'];
		const lint = (hardening) =>
			new ESLint({
				cwd: root,
				overrideConfigFile: true,
				overrideConfig: skysa({ root, hardening }),
			}).lintText('setTimeout(f, 1);\n', { filePath: join(root, 'app/x.js') });
		await expect(lint({ timers: { files, hint: '' } })).rejects.toThrow(
			/no-timers.*\n.*shorter than 1 character/u
		);
		await expect(lint({ effects: { files, hint: '' } })).rejects.toThrow(
			/no-effects.*\n.*shorter than 1 character/u
		);
		await expect(lint({ comments: { files, hint: '' } })).rejects.toThrow(
			/no-comments.*\n.*shorter than 1 character/u
		);
	});
});
