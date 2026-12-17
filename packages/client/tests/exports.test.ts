import { describe, expect, it } from 'vitest';

import { useLatest as fromEffects } from '../src/effects.js';
import { afterThis, setTimer, sleep, useLatest } from '../src/index.js';
import * as timers from '../src/timers.js';

describe('the package entry', () => {
	it('exports the controlled timer module, so an app imports its clock rather than copying it', () => {
		expect(setTimer).toBe(timers.setTimer);
		expect(sleep).toBe(timers.sleep);
		expect(afterThis).toBe(timers.afterThis);
	});

	it('exports useLatest from the controlled effect module', () => {
		expect(useLatest).toBe(fromEffects);
	});
});
