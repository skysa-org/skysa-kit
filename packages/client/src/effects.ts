import { useCallback, useInsertionEffect, useRef } from 'react';

/**
 * Returns a getter, the same one for the component's lifetime, that reads the
 * `value` its component was last committed with, for a handler or subscription
 * that outlives the render it was made in and must call the latest function it
 * was given, not the first. Every layout and passive effect of the commit,
 * the children's too, already reads the new value. Call it from there, not
 * during render, where it still reads the commit before.
 */
export const useLatest = <T>(value: T): (() => T) => {
	const latest = useRef(value);
	useInsertionEffect(() => {
		latest.current = value;
	});
	return useCallback(() => latest.current, []);
};
