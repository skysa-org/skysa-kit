import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { noComments } from './rules/no-comments.js';
import { noEffects } from './rules/no-effects.js';
import { noTimers } from './rules/no-timers.js';

const { version } = JSON.parse(readFileSync(join(import.meta.dirname, 'package.json'), 'utf8'));

export const plugin = {
	meta: { name: '@skysa/eslint-config', version },
	rules: { 'no-effects': noEffects, 'no-timers': noTimers, 'no-comments': noComments },
};
