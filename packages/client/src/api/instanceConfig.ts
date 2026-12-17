import { useCallback, useState, useSyncExternalStore } from 'react';

import { createStore, type Store } from '../store/emitter.js';
import type { ApiClient, InstanceConfig } from './client.js';

/** A server answer: still being asked, not reachable, or what it said. */
export type Asked<T> =
	{ kind: 'asking' } | { kind: 'unreachable' } | { kind: 'answered'; value: T };

export const answer = <T>(asked: Asked<T>): T | undefined =>
	asked.kind === 'answered' ? asked.value : undefined;

type Asking = Pick<ApiClient, 'config'>;

/**
 * One `/api/config` request per client, however many components want it.
 *
 * `/api/*` is `NetworkOnly` in the service worker and must stay that way —
 * binding follows what the server says and a cached answer is how a device
 * ends up acting on a connection that has gone (skysa-notes' docs/history.md, Phase 2). So
 * nothing below us de-duplicates this, and two components each asking on mount
 * really are two round trips on every open.
 *
 * Keyed by the client rather than held in a single module-level slot, because
 * a slot would be shared between tests: each test builds its own client, and
 * the second one would be answered with the first one's config — or, worse,
 * with a promise made against a `fetch` that test has since torn down. A
 * `WeakMap` also lets the entry go when the client does.
 *
 * Deliberately not a retry. A config that could not be fetched leaves the app
 * working with what it already knows, and the next reload asks again; a hook
 * that retried on a timer would put a request loop behind every render of a
 * page the user may simply be reading offline.
 */
const asked = new WeakMap<Asking, Promise<InstanceConfig>>();

const configFor = (client: Asking): Promise<InstanceConfig> => {
	const already = asked.get(client);
	if (already !== undefined) return already;
	const asking = client.config();
	asked.set(client, asking);
	// A failure is not worth remembering: left in the map, one flight of
	// airplane mode would answer `unreachable` for the life of the tab.
	void asking.catch(() => {
		asked.delete(client);
	});
	return asking;
};

const answering = (
	client: Asking,
	answered: Store<Asked<InstanceConfig>>,
	listener: () => void
): (() => void) => {
	const gone = new AbortController();
	void configFor(client)
		.then((value) => {
			if (!gone.signal.aborted) answered.set({ kind: 'answered', value });
		})
		.catch(() => {
			if (!gone.signal.aborted) answered.set({ kind: 'unreachable' });
		});
	const stop = answered.subscribe(listener);
	return () => {
		gone.abort();
		stop();
	};
};

const sameAnswer = (held: Asked<InstanceConfig>, next: Asked<InstanceConfig>): boolean =>
	held.kind === next.kind &&
	(held.kind !== 'answered' ||
		next.kind !== 'answered' ||
		JSON.stringify(held.value) === JSON.stringify(next.value));

/**
 * What `/api/config` says, asked once per client however many components use it.
 *
 * `client` must be stable: made once, outside render (at module scope, in a
 * context, or with `useState(() => createApiClient(...))`). A client made
 * during render is a new key on every render, so each render sends a request of
 * its own and nothing is shared between components. An answer equal to the one
 * held does not render again, which keeps such a caller from looping, but every
 * render of it still asks the server again.
 */
export const useInstanceConfig = (client: Asking): Asked<InstanceConfig> => {
	const [answered] = useState(() =>
		createStore<Asked<InstanceConfig>>({ kind: 'asking' }, sameAnswer)
	);
	const watch = useCallback(
		(listener: () => void) => answering(client, answered, listener),
		[client, answered]
	);
	return useSyncExternalStore(watch, answered.get, answered.get);
};
