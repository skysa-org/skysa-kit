import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useLatest } from '../src/effects.js';

describe('useLatest', () => {
	it('gives one getter across renders, reading the latest value', () => {
		const { result, rerender } = renderHook(({ value }) => useLatest(value), {
			initialProps: { value: 'first' },
		});
		const getter = result.current;
		expect(getter()).toBe('first');
		rerender({ value: 'second' });
		expect(result.current).toBe(getter);
		expect(getter()).toBe('second');
	});
});
