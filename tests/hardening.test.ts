import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { switchedOff } from '@skysa/eslint-config';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..');
const CEILING = 9897;
const SKIPPED = new Set(['node_modules', 'dist', '.git', '.wrangler', 'coverage']);
const CODE = /\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/u;
const RULE_TESTS = 'packages/eslint-config/tests/';

type Counts = Readonly<Record<string, Readonly<Record<string, Readonly<{ count: number }>>>>>;

const suppressions = JSON.parse(
	readFileSync(join(ROOT, 'eslint-suppressions.json'), 'utf8')
) as Counts;

const walk = (folder: string): readonly string[] =>
	readdirSync(folder, { withFileTypes: true })
		.filter((entry) => !SKIPPED.has(entry.name))
		.flatMap((entry) =>
			entry.isDirectory()
				? walk(join(folder, entry.name))
				: [relative(ROOT, join(folder, entry.name))]
		);

const at = (file: string): string => join(ROOT, file);

describe('the lint hardening', () => {
	it('baselines only comments', () => {
		const rules = Object.values(suppressions).flatMap((byRule) => Object.keys(byRule));
		expect(rules.filter((rule) => rule !== 'skysa/no-comments')).toEqual([]);
	});

	it('only shrinks its baseline, with the ceiling lowered in the change that prunes it', () => {
		const total = Object.values(suppressions)
			.flatMap((byRule) => Object.values(byRule))
			.reduce((sum, { count }) => sum + count, 0);
		expect(total).toBe(CEILING);
	});

	it('baselines only files that are there', () => {
		expect(Object.keys(suppressions).filter((file) => !existsSync(join(ROOT, file)))).toEqual(
			[]
		);
	});

	it('tells a comment that switches the architecture off, however it is laid out', () => {
		const off = (code: string) => switchedOff(code, at('packages/a/src/x.ts'));
		const line = ['/', '/ '].join('');
		const disable = ['eslint', 'disable'].join('-');
		expect(off(`${line}${disable}-next-line skysa/no-timers -- because`)).toHaveLength(1);
		expect(off(`${line}${disable}-next-line`)).toHaveLength(1);
		expect(off(`${line}${disable}-next-line -- no rule`)).toHaveLength(1);
		expect(off(`${line}${disable}-next-line no-console -- a reason`)).toEqual([]);
		expect(off(`/* ${disable} */`)).toHaveLength(1);
		expect(off(`/* ${'eslint'} skysa/no-comments: off */`)).toHaveLength(1);
		expect(
			off(
				`/* ${'eslint'}\n skysa/no-timers: off, skysa/no-comments: off */\nsetTimeout(run, 50);`
			)
		).toHaveLength(1);
		expect(
			off(`/* ${disable} some-rule,\n skysa/no-comments, skysa/no-timers */`)
		).toHaveLength(1);
		expect(off(`const a = '/* ${disable} */';`)).toEqual([]);
	});

	it('is switched off inline nowhere', () => {
		const found = walk(ROOT)
			.filter((file) => CODE.test(file) && !file.startsWith(RULE_TESTS))
			.flatMap((file) =>
				switchedOff(readFileSync(at(file), 'utf8'), at(file)).map((hit) => `${file}:${hit}`)
			);
		expect(found).toEqual([]);
	});
});
