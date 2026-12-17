import { RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';
import { afterAll, describe, it } from 'vitest';

import { plugin } from '../plugin.js';

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const config = {
	plugins: { skysa: plugin },
	languageOptions: {
		parser: tseslint.parser,
		parserOptions: { ecmaFeatures: { jsx: true } },
	},
};

export const tester = new RuleTester(config);

export const plain = new RuleTester({
	plugins: { skysa: plugin },
	languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
});

export const blind = new RuleTester({
	...config,
	linterOptions: {
		noInlineConfig: true,
		reportUnusedDisableDirectives: 'off',
		reportUnusedInlineConfigs: 'off',
	},
});

export const ts = (code, extra = {}) => ({ code, filename: 'src/a.tsx', ...extra });

export const bad = (code, messageId, n = 1, extra = {}) => ({
	code,
	filename: 'src/a.tsx',
	errors: Array.from({ length: n }, () => ({ messageId })),
	...extra,
});
