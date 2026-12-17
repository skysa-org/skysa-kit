import { join, parse } from 'node:path';

import { describe, expect, it } from 'vitest';

import { switchedOff } from '../guard.js';

const blanket = '/* eslint-disable */\nsetTimeout(f, 1);';
const repo = join(import.meta.dirname, '..', '..', '..');
const top = parse(repo).root;

describe('switchedOff', () => {
	it('reads a file outside the current directory', () => {
		expect(switchedOff(blanket, join(top, 'elsewhere', 'src', 'x.ts'))).toHaveLength(1);
		expect(switchedOff(blanket, join(top, 'x.ts'))).toHaveLength(1);
	});

	it('reads a file at the root of the repository', () => {
		expect(switchedOff(blanket, join(repo, 'x.ts'))).toHaveLength(1);
		expect(switchedOff(blanket, join(repo, 'eslint.config.js'))).toHaveLength(1);
	});

	it('reads a relative path from the current directory', () => {
		expect(switchedOff(blanket, 'src/x.ts')).toHaveLength(1);
	});

	it('finds a file it cannot parse, wherever it is', () => {
		expect(switchedOff('const = ;', join(top, 'elsewhere', 'x.ts'))).toEqual([
			expect.stringMatching(/Parsing error/u),
		]);
		expect(switchedOff('const = ;', join(repo, 'x.ts'))).toHaveLength(1);
	});

	it('finds a file it has no configuration for, rather than passing it', () => {
		expect(switchedOff('const a = 1;', join(repo, 'node_modules', 'x.ts'))).toEqual([
			expect.stringMatching(/No matching configuration/u),
		]);
		expect(switchedOff('const a = 1;', join(top, 'elsewhere', 'x.vue'))).toHaveLength(1);
	});

	it.each([
		'/* eslint-disable --- why */',
		'/* eslint-disable -- */',
		'/* eslint-disable , */',
		"/* eslint-disable '' */",
	])('finds %s, which ESLint honors as a blanket', (directive) => {
		expect(switchedOff(`${directive}\n// prose\nsetTimeout(f, 1);`, 'src/x.ts')).toEqual([
			expect.stringMatching(/^1:1 An eslint-disable names the rule/u),
		]);
	});

	it('passes a clean file outside the current directory', () => {
		expect(switchedOff('const a = 1;', join(top, 'elsewhere', 'x.ts'))).toEqual([]);
	});
});
