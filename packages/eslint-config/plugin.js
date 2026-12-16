import { noComments } from './rules/no-comments.js';
import { noEffects } from './rules/no-effects.js';
import { noTimers } from './rules/no-timers.js';

export const plugin = {
	meta: { name: 'skysa' },
	rules: { 'no-effects': noEffects, 'no-timers': noTimers, 'no-comments': noComments },
};
