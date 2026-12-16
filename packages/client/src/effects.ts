import { useCallback, useLayoutEffect, useRef } from 'react';

/**
 * Reads the value its component was last committed with, for a subscription
 * that outlives the render it was made in and must call the latest function a
 * component was given, not the one it was given first.
 */
export const useLatest = <T>(value: T): (() => T) => {
	const latest = useRef(value);
	useLayoutEffect(() => {
		latest.current = value;
	});
	return useCallback(() => latest.current, []);
};
