import { render, renderHook } from '@testing-library/react';
import { useEffect, useLayoutEffect } from 'react';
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

	it("reads the new value in every effect of the commit, a child's layout effect included", () => {
		const seen = {
			own: [] as number[],
			childLayout: [] as number[],
			childPassive: [] as number[],
		};
		const Child = ({ get }: Readonly<{ get: () => number }>) => {
			useLayoutEffect(() => {
				seen.childLayout.push(get());
			});
			useEffect(() => {
				seen.childPassive.push(get());
			});
			return null;
		};
		const Parent = ({ value }: Readonly<{ value: number }>) => {
			const get = useLatest(value);
			useLayoutEffect(() => {
				seen.own.push(get());
			});
			return <Child get={get} />;
		};
		const { rerender } = render(<Parent value={1} />);
		rerender(<Parent value={2} />);
		expect(seen).toEqual({ own: [1, 2], childLayout: [1, 2], childPassive: [1, 2] });
	});

	it("gives a child's layout cleanup the value being left, and every other cleanup the one being entered", () => {
		const seen: string[] = [];
		const Child = ({ get, value }: Readonly<{ get: () => number; value: number }>) => {
			useLayoutEffect(
				() => () => {
					seen.push(`child layout cleanup ${get()}`);
				},
				[get, value]
			);
			useEffect(
				() => () => {
					seen.push(`child passive cleanup ${get()}`);
				},
				[get, value]
			);
			return null;
		};
		const Parent = ({ value }: Readonly<{ value: number }>) => {
			const get = useLatest(value);
			useLayoutEffect(
				() => () => {
					seen.push(`own layout cleanup ${get()}`);
				},
				[get, value]
			);
			return <Child get={get} value={value} />;
		};
		const { rerender } = render(<Parent value={1} />);
		rerender(<Parent value={2} />);
		expect(seen).toEqual([
			'child layout cleanup 1',
			'own layout cleanup 2',
			'child passive cleanup 2',
		]);
	});

	it('gives a cleanup the value being entered, while its own closure holds the one being left', () => {
		const flushed: Readonly<{ latest: string; closed: string }>[] = [];
		const Saver = ({ noteKey }: Readonly<{ noteKey: string }>) => {
			const key = useLatest(noteKey);
			useEffect(
				() => () => {
					flushed.push({ latest: key(), closed: noteKey });
				},
				[key, noteKey]
			);
			return null;
		};
		const { rerender } = render(<Saver noteKey="a" />);
		rerender(<Saver noteKey="b" />);
		expect(flushed).toEqual([{ latest: 'b', closed: 'a' }]);
	});
});
