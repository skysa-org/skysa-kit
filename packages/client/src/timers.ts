/**
 * `callback`, once, after `ms`. Returns the way to cancel it.
 * https://developer.mozilla.org/en-US/docs/Web/API/Window/setTimeout
 */
export const setTimer = (callback: () => void, ms: number): (() => void) => {
	const id = setTimeout(callback, ms);
	return () => {
		clearTimeout(id);
	};
};

/** Resolves after `ms`. */
export const sleep = (ms: number): Promise<void> =>
	new Promise((resolve) => {
		setTimeout(resolve, ms);
	});

/**
 * `callback`, once what is running now has finished and before anything else begins.
 * https://developer.mozilla.org/en-US/docs/Web/API/Window/queueMicrotask
 */
export const afterThis = (callback: () => void): void => {
	queueMicrotask(callback);
};
