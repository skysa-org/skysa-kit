import { afterEach, describe, expect, it, vi } from 'vitest';

import { afterThis, setTimer, sleep } from '../src/timers.js';

describe('timers', () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it('calls back once its time has come', () => {
		vi.useFakeTimers();
		const called = vi.fn();
		setTimer(called, 100);
		vi.advanceTimersByTime(99);
		expect(called).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1);
		expect(called).toHaveBeenCalledOnce();
	});

	it('does not call back once canceled', () => {
		vi.useFakeTimers();
		const called = vi.fn();
		const cancel = setTimer(called, 100);
		cancel();
		vi.advanceTimersByTime(1000);
		expect(called).not.toHaveBeenCalled();
	});

	it('sleeps for the time it is given', async () => {
		vi.useFakeTimers();
		const woke = vi.fn();
		void sleep(50).then(woke);
		await vi.advanceTimersByTimeAsync(49);
		expect(woke).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(1);
		expect(woke).toHaveBeenCalledOnce();
	});

	it('runs after the current task and before a timer', async () => {
		const order: string[] = [];
		setTimer(() => order.push('timer'), 0);
		afterThis(() => order.push('after'));
		order.push('now');
		await sleep(5);
		expect(order).toEqual(['now', 'after', 'timer']);
	});
});
