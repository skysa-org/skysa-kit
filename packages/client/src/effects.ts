import { useCallback, useInsertionEffect, useRef } from 'react';

/**
 * Returns a getter, the same one for the component's lifetime, that reads the
 * `value` its component was last committed with, for a handler or subscription
 * that outlives the render it was made in and must call the latest function it
 * was given, not the first. Every layout and passive effect of the commit,
 * the children's too, already reads the new value. Call it from there, not
 * during render, where it still reads the commit before.
 *
 * The component's own cleanups, and every passive cleanup, the children's
 * too, read the new value as well: the commit being entered, not the one
 * being left. A child's layout cleanup runs before the value is written, and
 * reads the one being left. A cleanup that must act on the value it was set
 * up with, such as a flush that saves under the key being left, uses the
 * value its own effect closed over, not this getter.
 */
export const useLatest = <T>(value: T): (() => T) => {
	const latest = useRef(value);
	useInsertionEffect(() => {
		latest.current = value;
	});
	return useCallback(() => latest.current, []);
};
