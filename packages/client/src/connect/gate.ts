import type { ConnectCodeCheck, EntitlementCode } from '@skysa/protocol';
import { cell } from '@skysa/storage';
import { useState, useSyncExternalStore } from 'react';

import { type ApiClient, ApiError } from '../api/client.js';
import { useLatest } from '../effects.js';
import {
	connectCodeTried,
	dropConnectCode,
	forgetLapsedConnectCode,
	type HeldConnectCode,
	heldConnectCodeRecord,
	holdAcceptedCode,
	renewHeldConnectCode,
	storedConnectCode,
	watchConnectCode,
} from '../store/connectCode.js';
import { afterThis, setTimer } from '../timers.js';

/**
 * The rules of an operator's gate (docs/ARCHITECTURE.md §6, "The gate"),
 * which every app had copied: asking the policy about a code typed into it,
 * asking again about a value held in its place, whether a refused connect is
 * about the code, and until when a gate showing a held code shows it. What is
 * held, and for how long, is `store/connectCode.ts`'s. The words are each
 * app's: an outcome here is what happened, not what to say about it.
 */

/** What the policy said of a code typed into the gate. */
export type ConnectCodeOutcome = Readonly<
	/** Taken, and held — or what the policy gave in its place — for as long as it said. */
	| { kind: 'accepted' }
	/** Not taken, with the policy's reason where it gave one. */
	| { kind: 'refused'; reason?: string }
	/** The instance has had as many guesses from this address as it allows for now. */
	| { kind: 'tooMany' }
	/** Not asked, or no answer: the server would not, or could not be reached. */
	| { kind: 'unchecked' }
>;

/**
 * What the policy says of `code`: `tooMany` where the instance has had as
 * many guesses from this address as it allows for now, and nothing where it
 * could not be asked or did not answer.
 */
const policySays = async (
	client: Pick<ApiClient, 'checkConnectCode'>,
	code: string
): Promise<ConnectCodeCheck | 'tooMany' | undefined> => {
	try {
		const result = await client.checkConnectCode(code);
		return result.ok ? result.value : undefined;
	} catch (error) {
		return error instanceof ApiError && error.status === 429 ? 'tooMany' : undefined;
	}
};

/**
 * Asks the operator's policy about a code typed into the gate, and holds it,
 * or what the policy gave in its place, for as long as the policy says, where
 * it is taken. Not `ApiClient.checkConnectCode`, which only asks: this is
 * what a gate calls.
 */
export const askAboutConnectCode = async (
	client: Pick<ApiClient, 'checkConnectCode'>,
	code: string
): Promise<ConnectCodeOutcome> => {
	const said = await policySays(client, code);
	if (said === undefined) return { kind: 'unchecked' };
	if (said === 'tooMany') return { kind: 'tooMany' };
	if (!said.accepted) {
		return said.reason === undefined
			? { kind: 'refused' }
			: { kind: 'refused', reason: said.reason };
	}
	holdAcceptedCode(code, said);
	return { kind: 'accepted' };
};

/**
 * How long the policy's word on a held value stands before the app asks again
 * as it loads, counted from that word or from this device last asking,
 * answered or not, whichever is later.
 */
export const ASK_AGAIN_MS = 60 * 60_000;

/**
 * When this page loaded, by this device's clock: a refused connect comes back
 * as a fresh load. The navigation's start, not this module's, which a chunk
 * loaded later or a module replaced in development would move; counted back
 * from `Date.now()`, the clock the stamps are on, not taken from
 * `performance.timeOrigin`, which a browser may put hours off that clock once
 * the device has slept.
 */
const LOADED = Date.now() - performance.now();

/** What a tab holds while it asks about a held value again, so another tab asks nothing meanwhile. */
const LOCK = 'skysa.connectCode.askAgain';

export interface AskAgainOptions {
	/**
	 * Whether the instance's gate takes a code, asked only once a value is held
	 * and due, so an app that has to ask the server for it (`/config`) asks
	 * only then. Where the gate no longer takes one, or it cannot say, nothing
	 * is asked.
	 */
	readonly asksForCode: () => boolean | Promise<boolean>;
	/**
	 * The app is loading after a refused connect: asked at once, whatever the
	 * hour, about a value nothing has happened to in this load.
	 */
	readonly refused?: boolean;
	/**
	 * This device's clock, where given in its place: every step of the asking
	 * judges and stamps by it. Another tab stamps by the device's own.
	 */
	readonly now?: number;
}

/**
 * Whether the policy's word on what is held is old enough to ask for again:
 * after a refused connect, where nothing has happened to it in this load —
 * no word from the policy and no asking — since the refusal came before the
 * load; and otherwise an hour after that word or this device's last asking.
 * A time ahead of `now` says nothing of how long it has been, from a clock
 * set back since, and counts as due; the asking stamps it back to `now`
 * (`connectCodeTried`), so it is due once, not on every call.
 */
const due = (held: HeldConnectCode, refused: boolean, now: number): boolean => {
	if (held.shown) return false;
	const since = Math.max(held.asked, held.tried);
	if (refused && since < LOADED && LOADED <= now) return true;
	return now < since || now - since >= ASK_AGAIN_MS;
};

/**
 * Whether what is stored is as it was: not replaced, dropped, let go of,
 * renewed or asked about meanwhile. Its end passing changes nothing, as for
 * the answer (`stillHeld`): it was good when the asking began.
 */
const unchanged = (held: HeldConnectCode): boolean => {
	const stored = storedConnectCode();
	return stored?.code === held.code && stored.asked === held.asked && stored.tried === held.tried;
};

/**
 * Whether what was asked about is still what is stored, or was let go of only
 * because its time ran out while the policy was asked: a renewal then keeps
 * it. One dropped before its end, or replaced, is not taken back.
 */
const stillHeld = (held: HeldConnectCode, now: number): boolean => {
	const stored = storedConnectCode();
	return stored === undefined ? held.until <= now : stored.code === held.code;
};

/** A value asked about in this load whose stamp storage would not keep. */
const unstamped = cell<string | undefined>(undefined);

/**
 * Whether to ask, the stamp made: where storage kept it, yes; where it would
 * not, only the first time in this load since it last kept one, since nothing
 * else stops the next call asking again.
 */
const once = (tried: HeldConnectCode, now: number): boolean => {
	if (tried.tried === now) {
		unstamped.current = undefined;
		return true;
	}
	if (unstamped.current === tried.code) return false;
	unstamped.current = tried.code;
	return true;
};

/** What is held, where it is due to be asked about again. */
const dueNow = (refused: boolean, now: number): HeldConnectCode | undefined => {
	const held = heldConnectCodeRecord(now);
	return held !== undefined && due(held, refused, now) ? held : undefined;
};

/** Whether the gate takes a code, where it can say: one that cannot is taken as no. */
const takesCode = async (asksForCode: AskAgainOptions['asksForCode']): Promise<boolean> => {
	try {
		return await asksForCode();
	} catch {
		return false;
	}
};

/**
 * `work`, where no other tab of this app is asking already, and nothing where
 * one is — or, where `wait`, once it is done: a store in `localStorage` is
 * read and written apart, so two tabs opening together would each find the
 * value due. In a browser without Web Locks, or one that refuses them here (a
 * sandboxed frame, whose storage is this tab's alone anyway), `work` alone. A
 * fault in `work` is its own.
 */
const alone = async (wait: boolean, work: () => Promise<void>): Promise<void> => {
	if (!('locks' in navigator)) return work();
	const began = cell(false);
	try {
		await navigator.locks.request(LOCK, { ifAvailable: !wait }, (lock) => {
			if (lock === null) return undefined;
			began.current = true;
			return work();
		});
	} catch (error) {
		if (began.current) throw error;
		await work();
	}
};

/**
 * What the policy gave to hold in place of a code (`ConnectCodeCheck.hold`),
 * asked about again as the app loads, where the instance's gate takes a code:
 * at most once an hour, and at once after a refused connect, once in that
 * load. Not while another tab is asking — after a refused connect, once it is
 * done, and judged again — so an app may call it from an effect.
 *
 * A typed code is not asked about again: it is good for as long as the policy
 * said when it took it, minutes as a rule, and an answer would add nothing.
 * Each asking costs one of the guesses the instance allows an address
 * (`connect-code:<ip>`), which the people behind one carrier's or one office's
 * address share, and someone typing a fresh code must not find them spent by
 * the others opening the app. So an asking counts from when it was made,
 * answered or not, and one with no answer — a limit reached, the network gone,
 * or `asksForCode` failing — waits the hour like any other.
 *
 * A policy that hands a device a pass says each time whether it still takes
 * it, and may answer with a fresh one, so a pass lives as long as the device
 * is used, where the policy gives it for longer than the hour: a shorter one
 * runs out unasked. One it no longer takes is let go of here, so the gate asks
 * for a code before a consent screen rather than after one. Not asked, or not
 * answered, it is kept: the callback still decides. Where what is held changes
 * while `asksForCode` answers, nothing is asked, though its end passing is no
 * change: it was good when the asking began, and a renewal keeps it. An answer
 * about a value no longer held, because a new code was typed meanwhile,
 * changes nothing.
 */
export const askHeldCodeAgain = async (
	client: Pick<ApiClient, 'checkConnectCode'>,
	{ asksForCode, refused = false, now: given }: AskAgainOptions
): Promise<void> => {
	// Read again under the lock, since another tab's stamps, made while this
	// one waited, would be later than a time read before; and again for the
	// answer, since the value may have run out by then.
	const clock = (): number => given ?? Date.now();
	if (dueNow(refused, clock()) === undefined) return;
	await alone(refused, async () => {
		const now = clock();
		const held = dueNow(refused, now);
		if (held === undefined) return;
		const tried = connectCodeTried(held.code, now);
		if (tried === undefined || !once(tried, now)) return;
		if (!(await takesCode(asksForCode)) || !unchanged(tried)) return;
		const said = await policySays(client, held.code);
		if (said === undefined || said === 'tooMany' || !stillHeld(tried, clock())) return;
		if (said.accepted) renewHeldConnectCode(tried, said, now);
		else dropConnectCode();
	});
};

/**
 * Whether a connect that came back is the policy turning down the code typed
 * into its gate: refused, with a plain no — `not_allowed`, or no code at all —
 * while this device held a code the person typed. That is what they can put
 * right, so the app says it is about the code, and lets it go so the field is
 * empty for the next. A `lapsed` or a `limit_reached` is about the account or
 * the instance; and a value the policy gave to hold is not thrown away on a no
 * that may be about the account, but asked about again (`askHeldCodeAgain`).
 */
export const codeWasRefused = ({
	refused,
	code,
}: Readonly<{ refused: boolean; code?: EntitlementCode | undefined }>): boolean =>
	refused &&
	(code === undefined || code === 'not_allowed') &&
	heldConnectCodeRecord()?.shown === true;

const LONGEST_TIMER_MS = 2 ** 31 - 1;

type Lapse = (code: string) => void;

const NOT_YET = Symbol('not yet');

const followingToItsEnd =
	(told: () => Lapse | undefined) =>
	(listener: () => void): (() => void) => {
		const showing = cell<HeldConnectCode | undefined>(undefined);
		const judged = cell<HeldConnectCode | typeof NOT_YET | undefined>(NOT_YET);
		const armed = cell<Readonly<{ until: number | undefined; cancel?: () => void }>>({
			until: undefined,
		});
		const wake = (until: number): void => {
			const now = Date.now();
			if (until <= now) {
				forgetLapsedConnectCode(now);
				return;
			}
			const cancel = setTimer(
				() => {
					wake(until);
				},
				Math.min(until - now, LONGEST_TIMER_MS)
			);
			armed.current = { until, cancel };
		};
		const follow = (): string | undefined => {
			const stored = storedConnectCode();
			if (judged.current === stored) return undefined;
			judged.current = stored;
			const before = showing.current;
			const now = Date.now();
			showing.current = stored?.shown === true && stored.until > now ? stored : undefined;
			const lapsed =
				before !== undefined && stored === undefined && before.until <= now
					? before.code
					: undefined;
			if (stored?.until !== armed.current.until) {
				armed.current.cancel?.();
				armed.current = { until: stored?.until };
				if (stored !== undefined) wake(stored.until);
			}
			return lapsed;
		};
		const tell = (lapsed: string | undefined): void => {
			if (lapsed === undefined) return;
			try {
				told()?.(lapsed);
			} catch (error) {
				afterThis(() => {
					throw error;
				});
			}
		};
		const stop = watchConnectCode(() => {
			const lapsed = follow();
			listener();
			tell(lapsed);
		});
		tell(follow());
		return () => {
			stop();
			armed.current.cancel?.();
		};
	};

/**
 * Until when this device holds a code the gate took, for a gate showing it.
 * It follows the record as stored (`useSyncExternalStore`): another tab can
 * take or drop one, and this one ask about it again, each telling the store's
 * watchers. The hold also ends by the clock, which tells no one, so a timer
 * lets it go as it ends, and a render reads no clock. A hold found already
 * ended as the hook mounts is let go of as soon as React has subscribed to
 * the store, which may be just after the first paint. A browser runs a timer
 * that came due while the tab slept as it wakes, and any other read past the
 * end lets it go too; until then, for as long as a timer is late, this is the
 * end that has passed.
 *
 * `onLapse` is told which code it was, where a code the person typed, and
 * this hook showed while it was good, is let go of after its end, in this
 * tab or another: within the call that lets it go, once React has been told
 * to render, and before that render. What it throws stops neither that render
 * nor the other hooks the store tells; it is thrown again as a microtask, once
 * that call has returned. It is not told where one is dropped before its end, or where anything
 * else is held in its place: the field holds that now. A code let go of after
 * its end is a lapse even where another is held straight after, in the same
 * task, since the store tells of each. A drop that a tab asleep meanwhile
 * sees only after the end is, as far as it can tell, a lapse. It is never
 * told a value the policy gave to hold, which is never shown, or a code that
 * had run out before the hook could show it.
 *
 * A hold may run a year, longer than a browser's timer can count (2³¹ ms,
 * about 25 days, past which it fires at once), so the timer wakes at its
 * longest and is set again from there until the hold has truly ended.
 */
export const useConnectCodeHeldUntil = (onLapse?: (code: string) => void): number | undefined => {
	const told = useLatest(onLapse);
	const [watch] = useState(() => followingToItsEnd(told));
	return useSyncExternalStore(watch, storedConnectCode)?.until;
};
