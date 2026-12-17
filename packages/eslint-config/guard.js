import { parse, resolve } from 'node:path';

import { Linter } from 'eslint';
import tseslint from 'typescript-eslint';

import { plugin } from './plugin.js';

const config = [
	{
		files: ['**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}'],
		plugins: { skysa: plugin },
		languageOptions: {
			parser: tseslint.parser,
			parserOptions: { ecmaFeatures: { jsx: true } },
		},
		linterOptions: {
			noInlineConfig: true,
			reportUnusedDisableDirectives: 'off',
			reportUnusedInlineConfigs: 'off',
		},
		rules: { 'skysa/no-comments': 'error' },
	},
];

const OFF = new Set(['disable', 'blanket']);

const UNMATCHED = /^No matching configuration found for /u;

const finding = (message) =>
	message.fatal === true ||
	(message.ruleId === null && UNMATCHED.test(message.message)) ||
	(message.ruleId === 'skysa/no-comments' && OFF.has(message.messageId));

/**
 * Each comment in `code` that switches a `skysa/*` rule off, or every rule with
 * an `eslint-disable` that names none, as `line:column message`. It reads with
 * inline config ignored, so no comment can switch this off; a file it cannot
 * parse, or one it finds no configuration for, such as one under `node_modules`
 * or of another language, is its own finding. `filename` is the file's path,
 * read from the current directory when relative, and may be anywhere. A repo
 * with `hardening` on runs it over each of its files in a test that fails on
 * any finding: lint alone cannot see a baselined file drop a comment and add a
 * new problem under one.
 */
export const switchedOff = (code, filename) => {
	const path = resolve(filename);
	return new Linter({ configType: 'flat', cwd: parse(path).root })
		.verify(code, config, path)
		.filter(finding)
		.map((message) => `${message.line}:${message.column} ${message.message}`);
};
