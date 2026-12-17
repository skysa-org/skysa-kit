import { MAX_CONNECT_CODE } from '@skysa/protocol';
import { cell } from '@skysa/storage';

import { afterThis } from '../timers.js';
import { createEmitter } from './emitter.js';

/**
 * A code the operator's policy accepted at the connect gate
 * (`ConnectGate.connectCode` and `EntitlementProvider.checkCode` in
 * `@skysa/protocol`), held for as long as the policy said it is good, and no
 * longer.
 *
 * It has to outlive the page. Connecting leaves the app for the provider's
 * consent screen and comes back as a fresh load, and a code good for several
 * accounts that had to be typed again for each would be one the gate forgot.
 * So it is kept in `localStorage` beside the time it stops being good: closing
 * the tab or the installed app and coming back inside that time finds it, and
 * a read after it finds nothing and lets it go: just after, in a microtask,
 * and never during the read, since a gate reads it as it renders, and a
 * watcher told then would set another component's state in the middle of that
 * render. It was `sessionStorage` while
 * the app could not know how long a code was good for, because a code kept for
 * later visits would have outlived what it meant; the end the policy gives is
 * what keeps that from happening now.
 *
 * It is none of the three kinds of secret (CLAUDE.md). The operator issued it
 * to the person typing it, it is worth only what their policy decides, and the
 * server carries it no further than that policy. It is not a credential to
 * anything this app holds.
 *
 * What is held may instead be what the policy gave in exchange for the code
 * (`ConnectCodeCheck.hold`): a pass for this device, kept for as long as the
 * policy says, up to a year, and renewed each time the app loads and asks
 * about it again. That is still none of the three kinds — it reaches no
 * storage and no credential — but it is a bearer to the operator's policy:
 * whoever copies it out of this browser can connect what the policy would let
 * this device connect, until the policy stops taking it. It shares the third
 * kind's exposure, then, and what keeps it is the same `script-src 'self'`. It
 * is never shown: the gate names a held value only when it is what was typed.
 *
 * Every access is guarded: a browser with storage turned off throws on the
 * property itself. The code is then held in memory instead, which is enough to
 * send it with the connect it was accepted for, and forgotten on the way back.
 */

const KEY = 'skysa.connectCode';

export interface HeldConnectCode {
	readonly code: string;
	/** When it stops being good, by this device's clock. */
	readonly until: number;
	/** Whether it is what the person typed, and so theirs to see; not, when it is the policy's `hold`. */
	readonly shown: boolean;
	/**
	 * When the policy last said it would take it, by this device's clock, and
	 * no later than this device last asked about it again: a word dated ahead
	 * by a clock since set back is taken as of that asking.
	 */
	readonly asked: number;
	/**
	 * When this device last asked the policy about it again, answered or not,
	 * by this device's clock: 0 where it has not.
	 */
	readonly tried: number;
}

/** Told after every change to what is held, so a gate showing it can follow. */
const watchers = createEmitter();

/** Where the code is when storage is refused, and never read otherwise. */
const memory = cell<HeldConnectCode | undefined>(undefined);

/** What was stored, if it is something this app stored: anything else is nothing. */
const parse = (raw: string | null): HeldConnectCode | undefined => {
	if (raw === null) return undefined;
	try {
		const value: unknown = JSON.parse(raw);
		if (typeof value !== 'object' || value === null) return undefined;
		const { code, until, shown, asked, tried } = value as Record<string, unknown>;
		return typeof code === 'string' &&
			code !== '' &&
			code.length <= MAX_CONNECT_CODE &&
			typeof until === 'number' &&
			Number.isFinite(until)
			? // A code kept before there were holds was typed, so it may be shown,
				// and when it was asked about is not known.
				{
					code,
					until,
					shown: shown !== false,
					asked: typeof asked === 'number' && Number.isFinite(asked) ? asked : 0,
					tried: typeof tried === 'number' && Number.isFinite(tried) ? tried : 0,
				}
			: undefined;
	} catch {
		return undefined;
	}
};

/** What was last read, so storage that has not changed answers with the same record. */
const lastRead = cell<
	Readonly<{ raw: string | null; held: HeldConnectCode | undefined }> | undefined
>(undefined);

const read = (): HeldConnectCode | undefined => {
	try {
		const raw = globalThis.localStorage.getItem(KEY);
		const last = lastRead.current;
		if (last?.raw === raw) return last.held;
		const held = parse(raw);
		lastRead.current = { raw, held };
		return held;
	} catch {
		return memory.current;
	}
};

const write = (held: HeldConnectCode | undefined): void => {
	memory.current = held;
	try {
		if (held === undefined) globalThis.localStorage.removeItem(KEY);
		else globalThis.localStorage.setItem(KEY, JSON.stringify(held));
	} catch {
		// Kept in memory above.
	}
	watchers.emit();
};

/**
 * Let go of what is held where its time has come, telling whoever is
 * watching, and of nothing else.
 */
export const forgetLapsedConnectCode = (now = Date.now()): void => {
	const held = read();
	if (held !== undefined && held.until <= now) write(undefined);
};

/** Whether a read past the end has asked for it to be let go of already, so a render's reads ask once. */
const forgetting = cell(false);

/**
 * What is held while it is good, read once, for a rule that needs several of
 * its parts as they were together. One past its end is let go of just after
 * it is read, never during: the read itself writes nothing and tells no one.
 * What is let go of then is what has run out by this device's clock, not by
 * `now`, which a caller may have set ahead.
 */
export const heldConnectCodeRecord = (now = Date.now()): HeldConnectCode | undefined => {
	const held = read();
	if (held === undefined) return undefined;
	if (held.until > now) return held;
	if (!forgetting.current) {
		forgetting.current = true;
		afterThis(() => {
			forgetting.current = false;
			forgetLapsedConnectCode();
		});
	}
	return undefined;
};

/**
 * What is stored, whether or not it has run out, and the same record for as
 * long as storage is unchanged: a snapshot for `useSyncExternalStore`, which
 * must not change by the clock alone. A reader says what has run out.
 */
export const storedConnectCode: () => HeldConnectCode | undefined = read;

export const heldConnectCode = (now = Date.now()): string | undefined =>
	heldConnectCodeRecord(now)?.code;

/** When the held code stops being good, so a gate showing it can go back to asking. */
export const connectCodeHeldUntil = (now = Date.now()): number | undefined =>
	heldConnectCodeRecord(now)?.until;

/** Whether what is held is what the person typed, which the gate may show; false for a `hold`. */
export const heldConnectCodeShown = (now = Date.now()): boolean =>
	heldConnectCodeRecord(now)?.shown === true;

/**
 * When the policy last said it would take what is held, no later than this
 * device last asked about it again: 0 where that is not known.
 */
export const connectCodeAskedAt = (now = Date.now()): number | undefined =>
	heldConnectCodeRecord(now)?.asked;

/**
 * Calls `watcher` after every change to what is held, in this tab or another
 * (the `storage` event, which a browser sends only to the other tabs); the
 * returned function stops it.
 */
export const watchConnectCode = (watcher: () => void): (() => void) => {
	const elsewhere = (event: StorageEvent) => {
		if (event.key === KEY || event.key === null) watcher();
	};
	const stop = watchers.subscribe(watcher);
	globalThis.addEventListener('storage', elsewhere);
	return () => {
		stop();
		globalThis.removeEventListener('storage', elsewhere);
	};
};

const hold = (
	value: string,
	expiresIn: number,
	{ shown, tried }: Pick<HeldConnectCode, 'shown' | 'tried'>,
	now: number
): void => {
	const code = value.trim().slice(0, MAX_CONNECT_CODE);
	write(
		code === '' || !(expiresIn > 0)
			? undefined
			: { code, until: now + expiresIn * 1000, shown, asked: now, tried }
	);
};

/**
 * Held trimmed and bounded, as the server takes it, for `expiresIn` seconds
 * from `now`: what the policy said when it accepted it. A blank one, or one
 * good for no time at all, is none.
 */
export const holdConnectCode = (typed: string, expiresIn: number, now = Date.now()): void => {
	hold(typed, expiresIn, { shown: true, tried: 0 }, now);
};

/**
 * What the policy said, accepting `sent`, held as it said: its `hold` in place
 * of what was sent where it gave one, never shown; otherwise `sent` itself,
 * shown as it was if it is what is held already (a value asked about again as
 * the app loads) and as typed if not. A value asked about again keeps when it
 * was, so the answer does not make it due again at once.
 */
export const holdAcceptedCode = (
	sent: string,
	answer: Readonly<{ expiresIn: number; hold?: string }>,
	now = Date.now()
): void => {
	const held = heldConnectCodeRecord(now);
	const again = held?.code === sent.trim() ? held : undefined;
	const tried = again?.tried ?? 0;
	if (answer.hold === undefined)
		hold(sent, answer.expiresIn, { shown: again?.shown ?? true, tried }, now);
	else hold(answer.hold, answer.expiresIn, { shown: false, tried }, now);
};

/**
 * That this device is asking the policy about `code` again, at `now`, where
 * it is still what is held, so it is not asked about again straight after,
 * answered or not. The policy's last word, if it is dated ahead of `now` by a
 * clock since set back, is taken as `now`, so the next asking counts from
 * here. What is held then, as read back — without the stamp where storage
 * would not take it — or nothing where `code` is not held.
 */
export const connectCodeTried = (code: string, now = Date.now()): HeldConnectCode | undefined => {
	const held = heldConnectCodeRecord(now);
	if (held?.code !== code) return undefined;
	write({ ...held, asked: Math.min(held.asked, now), tried: now });
	const back = heldConnectCodeRecord(now);
	return back?.code === code ? back : undefined;
};

/**
 * What the policy said, asked about `held` again and taking it: its `hold` in
 * place of it where it gave one, otherwise `held` itself, for as long as it
 * said, never shown, and keeping when it was asked about. Not `holdAcceptedCode`,
 * which tells a value asked about again from a typed one by what is held now,
 * and would take a pass let go of meanwhile for a typed code, to be shown.
 */
export const renewHeldConnectCode = (
	held: HeldConnectCode,
	answer: Readonly<{ expiresIn: number; hold?: string }>,
	now = Date.now()
): void => {
	hold(answer.hold ?? held.code, answer.expiresIn, { shown: false, tried: held.tried }, now);
};

export const dropConnectCode = (): void => {
	write(undefined);
};
