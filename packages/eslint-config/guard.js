import { Linter } from 'eslint';
import tseslint from 'typescript-eslint';

import { plugin } from './plugin.js';

const linter = new Linter({ configType: 'flat' });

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

/**
 * Each comment in `code` that switches a `skysa/*` rule off, or every rule with
 * an `eslint-disable` that names none, as `line:column message`. It reads with
 * inline config ignored, so no comment can switch this off, and a file it cannot
 * parse is its own finding. `filename` is the file's absolute path.
 */
export const switchedOff = (code, filename) =>
	linter
		.verify(code, config, filename)
		.filter(
			(message) =>
				message.fatal === true ||
				(message.ruleId === 'skysa/no-comments' && OFF.has(message.messageId))
		)
		.map((message) => `${message.line}:${message.column} ${message.message}`);
