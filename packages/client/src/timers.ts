/**
 * Calls `callback` once, `ms` milliseconds from now, and returns a function
 * that cancels it; canceling after it has run, or twice, does nothing.
 * Code whose feature is time takes this as a port, so a test can drive it.
 * https://developer.mozilla.org/en-US/docs/Web/API/Window/setTimeout
 */
export const setTimer = (callback: () => void, ms: number): (() => void) => {
	const id = setTimeout(callback, ms);
	return () => {
		clearTimeout(id);
	};
};

/** Resolves `ms` milliseconds from now; it cannot be canceled. */
export const sleep = (ms: number): Promise<void> =>
	new Promise((resolve) => {
		setTimeout(resolve, ms);
	});

/**
 * Calls `callback` as a microtask: once the code running now, and the promise
 * reactions already queued, have finished, and before any timer, event or render.
 * https://developer.mozilla.org/en-US/docs/Web/API/Window/queueMicrotask
 */
export const afterThis = (callback: () => void): void => {
	queueMicrotask(callback);
};
