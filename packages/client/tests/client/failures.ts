import { AuthError, cell, RateLimitError } from '@skysa/storage';
import type { MergeInput } from '@skysa/sync';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ApiClient } from '../../src/api/client.js';
import { needsReconnect, type SchedulerStatus, type SyncPhase } from '../../src/sync/scheduler.js';
import { type ClientDevice, fileOf, type ScheduleOptions } from './device.js';
import {
	BACKOFF,
	DEBOUNCE,
	deferred,
	focused,
	HOUR,
	INTERVAL,
	nextTimer,
	presenting,
	quiet,
	reaches,
	remote,
	started,
	stopSchedulers,
} from './schedulerHarness.js';

/**
 * A sync failing, and what the scheduler says and does about it, over a device
 * made new for each test by `makeDevice`: the kit runs it over the ports in
 * memory, and an app over its own database with its own scheduler. What the
 * device keeps is read through the engine's store (`ClientStore.syncStore`).
 */
export const describeFailures = (
	name: string,
	makeDevice: () => ClientDevice | Promise<ClientDevice>
) => {
	const bound = async () => {
		const device = await makeDevice();
		await device.bind('c1');
		return device;
	};

	describe(`failures, ${name}`, () => {
		afterEach(stopSchedulers);

		it('retries with a backoff that doubles, up to its cap, and resets on success', async () => {
			const device = await bound();
			const h = started(device);
			await reaches(h.scheduler, 'idle');
			h.remote.fake.setFault((call) =>
				call.op === 'changes' ? new Error('503 Service Unavailable') : undefined
			);

			await h.scheduler.syncNow();
			expect(h.scheduler.status()).toMatchObject({
				phase: 'retrying',
				error: '503 Service Unavailable',
			});
			const delays = [h.env.pending()];
			const wait = async (ms: number) => {
				const before = h.remote.pulls();
				h.env.advance(ms);
				await vi.waitFor(() => {
					expect(h.remote.pulls()).toBe(before + 1);
				});
				await reaches(h.scheduler, 'retrying');
				delays.push(h.env.pending());
			};
			await wait(BACKOFF);
			await wait(2 * BACKOFF);
			await wait(4 * BACKOFF);

			expect(delays).toEqual([[BACKOFF], [2 * BACKOFF], [4 * BACKOFF], [4 * BACKOFF]]);

			h.remote.fake.setFault(undefined);
			h.env.advance(4 * BACKOFF);
			await reaches(h.scheduler, 'idle');
			expect(h.scheduler.status().error).toBeUndefined();
			expect(h.env.pending()).toEqual([INTERVAL]);

			h.remote.fake.setFault((call) =>
				call.op === 'changes' ? new Error('again') : undefined
			);
			await h.scheduler.syncNow();
			expect(h.env.pending()).toEqual([BACKOFF]);
		});

		it('leaves a retry to its backoff when an edit or focus comes first', async () => {
			const device = await bound();
			const note = await device.create('c1', 'Plan', 'one\n');
			const h = started(device);
			await vi.waitFor(() => {
				expect(h.remote.fake.contentAt(note.path)).toContain('one');
			});
			await reaches(h.scheduler, 'idle');
			h.remote.fake.setFault((call) => (call.op === 'write' ? new Error('503') : undefined));
			await device.edit('c1', note.id, 'two\n');
			await quiet();
			h.env.advance(DEBOUNCE);
			await reaches(h.scheduler, 'retrying');
			const pulls = h.remote.pulls();

			// An edit to another note queues an op of its own, so its debounce is armed.
			const other = await device.create('c1', 'Other', 'other\n');
			await device.edit('c1', note.id, 'three\n');
			await quiet();
			expect(h.env.pending()).toEqual([DEBOUNCE, BACKOFF]);
			h.env.advance(DEBOUNCE);
			h.env.fire('focus');
			h.env.state.visible = false;
			h.env.state.visible = true;
			h.env.fire('visibilitychange');
			await quiet();

			expect(h.remote.pulls()).toBe(pulls);
			expect(
				(await device.store.syncStore('c1').pendingOps()).map((op) => op.attempts)
			).toEqual([1, 0]);

			// The backoff's own retry, and the outage is over.
			h.remote.fake.setFault(undefined);
			h.env.advance(BACKOFF - DEBOUNCE);
			// The two writes are sent together, so either may land first.
			await vi.waitFor(() => {
				expect(h.remote.fake.contentAt(note.path)).toContain('three');
				expect(h.remote.fake.contentAt(other.path)).toContain('other');
			});
			await reaches(h.scheduler, 'idle');

			// And with nothing failing, focus syncs straight away again.
			h.env.fire('focus');
			await vi.waitFor(() => {
				expect(h.remote.pulls()).toBe(pulls + 2);
			});
		});

		it('does not follow a failed sync straight away for a focus that came during it', async () => {
			const device = await bound();
			const h = started(device);
			await reaches(h.scheduler, 'idle');
			const held = deferred();
			h.remote.gate.set('changes', held.promise);
			h.remote.fake.setFault((call) =>
				call.op === 'changes' ? new Error('503') : undefined
			);

			const arrived = h.remote.gated();
			const running = h.scheduler.syncNow();
			await vi.waitFor(() => {
				expect(h.remote.gated()).toBe(arrived + 1);
			});
			h.env.fire('focus');
			h.remote.gate.delete('changes');
			held.resolve();
			await running;
			await quiet();

			expect(h.remote.gated()).toBe(arrived + 1);
			expect(h.scheduler.status().phase).toBe('retrying');
			expect(h.env.pending()).toEqual([BACKOFF]);
		});

		it('does follow a sync that went well for a focus that came during it', async () => {
			const device = await bound();
			const h = started(device);
			await reaches(h.scheduler, 'idle');
			const held = deferred();
			h.remote.gate.set('changes', held.promise);

			const arrived = h.remote.gated();
			const running = h.scheduler.syncNow();
			await vi.waitFor(() => {
				expect(h.remote.gated()).toBe(arrived + 1);
			});
			h.env.fire('focus');
			h.remote.gate.delete('changes');
			held.resolve();
			await running;

			expect(h.remote.gated()).toBe(arrived + 2);
		});

		it('is not left deaf when the network drops during a backoff and no online event follows', async () => {
			const device = await bound();
			const note = await device.create('c1', 'Plan', 'one\n');
			const h = started(device);
			await reaches(h.scheduler, 'idle');
			h.remote.fake.setFault((call) =>
				call.op === 'changes' ? new Error('503') : undefined
			);
			await h.scheduler.syncNow();
			expect(h.scheduler.status().phase).toBe('retrying');
			h.remote.fake.setFault(undefined);

			// The network goes, and comes back while the tab is frozen: no `online`.
			h.env.state.online = false;
			h.env.fire('offline');
			expect(h.env.pending()).toEqual([]);
			h.env.state.online = true;
			const before = h.remote.pulls();

			// Focus is heard: it runs a sync, which ends where `offline` left it.
			h.env.fire('focus');
			await reaches(h.scheduler, 'idle');
			expect(h.remote.pulls()).toBeGreaterThan(before);

			// So is an edit: its debounce is armed, and its push goes when that is
			// due. Waited for rather than raced against the focus's sync, which
			// sends the edit only where it is queued before that sync pushes.
			await device.edit('c1', note.id, 'two\n');
			await vi.waitFor(() => {
				expect(h.env.pending()).toContain(DEBOUNCE);
			});
			h.env.advance(DEBOUNCE);
			await vi.waitFor(() => {
				expect(h.remote.fake.contentAt(note.path)).toContain('two');
			});
			await reaches(h.scheduler, 'idle');
		});

		it('refreshes a token the provider refuses, and carries on', async () => {
			const device = await bound();
			const h = started(device);
			await reaches(h.scheduler, 'idle');
			h.remote.rejected.add('t1');

			await h.scheduler.syncNow();

			expect(h.scheduler.status().phase).toBe('idle');
			expect(h.server.token).toHaveBeenCalledTimes(2);
			expect(h.remote.tokensUsed.at(-1)).toBe('t2');
			expect((await device.keptToken('c1'))?.accessToken).toBe('t2');
		});

		it('asks for attention when the server will not mint a token, and does not retry', async () => {
			const device = await bound();
			const token = vi.fn<ApiClient['token']>(() =>
				Promise.resolve({ ok: false, refusal: 'reauthorize_required' })
			);
			const h = started(device, { client: presenting(token) });

			await reaches(h.scheduler, 'attention');

			expect(h.scheduler.status().refusal).toBe('reauthorize_required');
			expect(needsReconnect(h.scheduler.status())).toBe(true);
			expect(h.env.pending()).toEqual([]);
			expect(h.remote.fake.callLog()).toEqual([]);
		});

		it("says what the operator's policy said, beside a not_entitled, until a token is had", async () => {
			const device = await bound();
			const token = vi
				.fn<ApiClient['token']>()
				.mockResolvedValueOnce({
					ok: false,
					refusal: 'not_entitled',
					denial: { code: 'limit_reached', reason: 'This plan syncs two accounts.' },
				})
				.mockResolvedValue({
					ok: true,
					value: { accessToken: 'ok', expiresAt: Date.now() + HOUR },
				});
			const h = started(device, { client: presenting(token) });

			await reaches(h.scheduler, 'attention');
			expect(h.scheduler.status()).toMatchObject({
				refusal: 'not_entitled',
				denial: { code: 'limit_reached', reason: 'This plan syncs two accounts.' },
			});
			const syncing: SchedulerStatus[] = [];
			h.scheduler.subscribe((status) => {
				if (status.phase === 'syncing') syncing.push(status);
			});

			h.env.fire('focus');
			await reaches(h.scheduler, 'idle');
			expect(h.scheduler.status().denial).toBeUndefined();
			expect(needsReconnect(h.scheduler.status())).toBe(false);
			// Through the run that asks again, until it is answered: cleared with
			// the refusal, never before it or after it.
			expect(syncing[0]).toMatchObject({
				refusal: 'not_entitled',
				denial: { code: 'limit_reached', reason: 'This plan syncs two accounts.' },
			});
			expect(syncing.at(-1)?.refusal).toBeUndefined();
			expect(
				syncing.filter(
					(status) => (status.refusal === undefined) !== (status.denial === undefined)
				)
			).toEqual([]);
		});

		it('asks for attention when even a fresh token is refused', async () => {
			const device = await bound();
			const h = started(device);
			await reaches(h.scheduler, 'idle');
			h.remote.rejected.add('t1');
			h.remote.rejected.add('t2');

			await h.scheduler.syncNow();

			expect(h.scheduler.status()).toMatchObject({
				phase: 'attention',
				refusal: 'reauthorize_required',
				error: 'authorization required',
			});
			expect(needsReconnect(h.scheduler.status())).toBe(true);
			expect(h.env.pending()).toEqual([]);
		});

		it('keeps a provider refusing a fresh token standing until a run gets through', async () => {
			const device = await bound();
			const h = started(device);
			await reaches(h.scheduler, 'idle');
			h.remote.rejected.add('t1');
			h.remote.rejected.add('t2');
			await h.scheduler.syncNow();
			expect(h.scheduler.status().refusal).toBe('reauthorize_required');

			// A token the provider takes, and then the provider out of reach.
			h.remote.fake.setFault((call) =>
				call.op === 'changes' ? new Error('503 Service Unavailable') : undefined
			);
			await h.scheduler.syncNow();
			expect(h.scheduler.status()).toMatchObject({
				phase: 'retrying',
				refusal: 'reauthorize_required',
			});

			h.remote.fake.setFault(undefined);
			h.env.advance(BACKOFF);
			await reaches(h.scheduler, 'idle');
			expect(h.scheduler.status().refusal).toBeUndefined();
		});

		it("keeps the provider's refusal through a run whose pull it took and whose push it refused", async () => {
			const device = await bound();
			const note = await device.create('c1', 'Plan', '');
			const h = started(device);
			await reaches(h.scheduler, 'idle');
			h.remote.rejected.add('t1');
			h.remote.rejected.add('t2');
			await h.scheduler.syncNow();
			const said: SchedulerStatus[] = [];
			h.scheduler.subscribe((status) => {
				said.push(status);
			});

			// Read with a fresh token, and not written with one.
			await device.edit('c1', note.id, 'more\n');
			h.remote.fake.setFault((call) =>
				call.op === 'write' ? new AuthError('expired') : undefined
			);
			await h.scheduler.syncNow();

			expect(h.scheduler.status().phase).toBe('attention');
			expect(said.length).toBeGreaterThan(0);
			expect(said.filter((status) => status.refusal !== 'reauthorize_required')).toEqual([]);
		});

		it("lets the provider's refusal go where the server's stopped a run whose pull the provider took", async () => {
			const device = await bound();
			await device.create('c1', 'Plan', '');
			const ok = (accessToken: string, expiresAt = Date.now() + HOUR) =>
				({ ok: true, value: { accessToken, expiresAt } }) as const;
			const token = vi
				.fn<ApiClient['token']>()
				.mockResolvedValueOnce(ok('a'))
				.mockResolvedValueOnce(ok('b'))
				.mockResolvedValueOnce(ok('c'))
				// A renewal in the push, spent before it is used, and the server
				// refusing the next.
				.mockResolvedValueOnce(ok('d', 0))
				.mockResolvedValueOnce({ ok: false, refusal: 'not_entitled' })
				.mockResolvedValue(ok('f'));
			const h = started(device, { client: presenting(token) });
			h.remote.rejected.add('a');
			h.remote.rejected.add('b');
			await reaches(h.scheduler, 'attention');
			expect(h.scheduler.status().refusal).toBe('reauthorize_required');
			const wrote = cell(0);
			h.remote.fake.setFault((call) => {
				if (call.op !== 'write') return undefined;
				wrote.current += 1;
				return wrote.current === 1 ? new AuthError('expired') : undefined;
			});
			await h.scheduler.syncNow();
			expect(h.scheduler.status().refusal).toBe('not_entitled');
			await device.keepElsewhere('c1', {
				accessToken: 'from-another-tab',
				expiresAt: Date.now() + 10 * HOUR,
			});

			// A file beside a document, opened, which answers the server.
			await h.scheduler.sessionFor('c1')?.provider.list('');

			// The provider took the last run's tokens for its pull, and never refused
			// a fresh one in it.
			expect(h.scheduler.status().refusal).toBeUndefined();
			await reaches(h.scheduler, 'idle');
		});

		it("lets the provider's refusal go once a run's pull gets through, whatever its push comes to", async () => {
			const device = await bound();
			const note = await device.create('c1', 'Plan', '');
			const h = started(device);
			await reaches(h.scheduler, 'idle');
			h.remote.rejected.add('t1');
			h.remote.rejected.add('t2');
			await h.scheduler.syncNow();
			expect(h.scheduler.status().refusal).toBe('reauthorize_required');

			// A token the provider takes for a whole pull, and then cannot write with.
			await device.edit('c1', note.id, 'more\n');
			h.remote.fake.setFault((call) => (call.op === 'write' ? new Error('503') : undefined));
			await h.scheduler.syncNow();

			expect(h.scheduler.status().phase).toBe('retrying');
			expect(h.scheduler.status().refusal).toBeUndefined();
			expect(needsReconnect(h.scheduler.status())).toBe(false);
		});

		it('keeps a refusal through the run that asks again, and lets it go the moment a token is minted', async () => {
			const device = await bound();
			const token = vi
				.fn<ApiClient['token']>()
				.mockResolvedValueOnce({ ok: false, refusal: 'credential_revoked' })
				.mockResolvedValue({
					ok: true,
					value: { accessToken: 'ok', expiresAt: Date.now() + HOUR },
				});
			const h = started(device, { client: presenting(token) });
			await reaches(h.scheduler, 'attention');
			const held = deferred();
			h.remote.gate.set('changes', held.promise);
			const syncing: SchedulerStatus[] = [];
			h.scheduler.subscribe((status) => {
				if (status.phase === 'syncing') syncing.push(status);
			});

			const arrived = h.remote.gated();
			h.env.fire('focus');
			await vi.waitFor(() => {
				expect(h.remote.gated()).toBe(arrived + 1);
			});

			// What went wrong last time is not news, and stands until something
			// answers it: here, a token minted, which answers it then and there.
			expect(syncing[0]).toMatchObject({ error: undefined, refusal: 'credential_revoked' });
			expect(h.scheduler.status().phase).toBe('syncing');
			expect(h.scheduler.status().refusal).toBeUndefined();
			h.remote.gate.delete('changes');
			held.resolve();
			await reaches(h.scheduler, 'idle');
			expect(h.scheduler.status().refusal).toBeUndefined();
		});

		it('keeps a refusal through going offline, and a run while offline', async () => {
			const device = await bound();
			const token = vi.fn<ApiClient['token']>(() =>
				Promise.resolve({ ok: false, refusal: 'credential_revoked' })
			);
			const h = started(device, { client: presenting(token) });
			await reaches(h.scheduler, 'attention');

			h.env.state.online = false;
			h.env.fire('offline');
			expect(h.scheduler.status()).toMatchObject({
				phase: 'offline',
				refusal: 'credential_revoked',
			});
			expect(needsReconnect(h.scheduler.status())).toBe(true);

			await h.scheduler.syncNow();
			expect(h.scheduler.status()).toMatchObject({
				phase: 'offline',
				refusal: 'credential_revoked',
			});
		});

		it('keeps a refusal through a pause', async () => {
			const device = await bound();
			const token = vi.fn<ApiClient['token']>(() =>
				Promise.resolve({ ok: false, refusal: 'credential_revoked' })
			);
			const h = started(device, { client: presenting(token) });
			await reaches(h.scheduler, 'attention');

			h.scheduler.pause();

			expect(h.scheduler.status()).toMatchObject({
				phase: 'paused',
				refusal: 'credential_revoked',
			});
			await h.scheduler.syncNow();
			expect(h.scheduler.status()).toMatchObject({
				phase: 'attention',
				refusal: 'credential_revoked',
			});
		});

		it('keeps a provider refusing a fresh token standing through a pause', async () => {
			const device = await bound();
			const h = started(device);
			await reaches(h.scheduler, 'idle');
			h.remote.rejected.add('t1');
			h.remote.rejected.add('t2');
			await h.scheduler.syncNow();

			h.scheduler.pause();

			expect(h.scheduler.status()).toMatchObject({
				phase: 'paused',
				refusal: 'reauthorize_required',
			});
		});

		it("keeps a refusal through a cancel's hold, and once it is let go of", async () => {
			const device = await bound();
			const token = vi
				.fn<ApiClient['token']>()
				.mockResolvedValueOnce({ ok: false, refusal: 'credential_revoked' })
				.mockResolvedValue({
					ok: true,
					value: { accessToken: 'ok', expiresAt: Date.now() + HOUR },
				});
			const h = started(device, { client: presenting(token) });
			await reaches(h.scheduler, 'attention');
			h.env.state.online = false;

			const release = await h.scheduler.halt('c1');
			release();

			await reaches(h.scheduler, 'offline');
			expect(h.scheduler.status().refusal).toBe('credential_revoked');
		});

		it("asks a connection afresh where another source was synced during a cancel's hold", async () => {
			const device = await bound();
			const token = vi
				.fn<ApiClient['token']>()
				.mockResolvedValueOnce({ ok: false, refusal: 'credential_revoked' })
				.mockResolvedValue({
					ok: true,
					value: { accessToken: 'ok', expiresAt: Date.now() + HOUR },
				});
			const h = started(device, { client: presenting(token) });
			await reaches(h.scheduler, 'attention');
			const release = await h.scheduler.halt('c1');
			await device.bind('c2');
			await reaches(h.scheduler, 'idle');
			release();

			h.env.state.online = false;
			await device.show('c1');

			await reaches(h.scheduler, 'offline');
			expect(h.scheduler.status().refusal).toBeUndefined();
		});

		it('asks a connection afresh once the scheduler is started again', async () => {
			const device = await bound();
			const token = vi
				.fn<ApiClient['token']>()
				.mockResolvedValueOnce({ ok: false, refusal: 'credential_revoked' })
				.mockResolvedValue({
					ok: true,
					value: { accessToken: 'ok', expiresAt: Date.now() + HOUR },
				});
			const h = started(device, { client: presenting(token) });
			await reaches(h.scheduler, 'attention');
			h.scheduler.stop();

			h.env.state.online = false;
			h.scheduler.start();

			await reaches(h.scheduler, 'offline');
			expect(h.scheduler.status().refusal).toBeUndefined();
		});

		it('asks a connection afresh once another source has been synced in between', async () => {
			const device = await bound();
			const token = vi
				.fn<ApiClient['token']>()
				.mockResolvedValueOnce({ ok: false, refusal: 'credential_revoked' })
				.mockResolvedValue({
					ok: true,
					value: { accessToken: 'ok', expiresAt: Date.now() + HOUR },
				});
			const h = started(device, { client: presenting(token) });
			await reaches(h.scheduler, 'attention');
			await device.bind('c2');
			await reaches(h.scheduler, 'idle');

			// Shown again as a new binding is, and offline before its server is asked.
			h.env.state.online = false;
			await device.show('c1');

			await reaches(h.scheduler, 'offline');
			expect(h.scheduler.status().refusal).toBeUndefined();
		});

		it('syncs again once a token had outside a run answers what stopped it', async () => {
			const device = await bound();
			const token = vi.fn<ApiClient['token']>(() =>
				Promise.resolve({
					ok: false,
					refusal: 'not_entitled',
					denial: { code: 'lapsed', reason: 'Your plan ended.' },
				})
			);
			const h = started(device, { client: presenting(token) });
			await reaches(h.scheduler, 'attention');
			await device.keepElsewhere('c1', {
				accessToken: 'from-another-tab',
				expiresAt: Date.now() + 10 * HOUR,
			});

			// A file beside a document, opened: its read is not a run.
			await h.scheduler
				.sessionFor('c1')
				?.provider.list('')
				.catch(() => undefined);

			await reaches(h.scheduler, 'idle');
			expect(h.scheduler.status().refusal).toBeUndefined();
			expect(h.scheduler.status().error).toBeUndefined();
		});

		it('leaves a backoff to its timer where a token had outside a run answers what stood', async () => {
			const device = await bound();
			const token = vi
				.fn<ApiClient['token']>()
				.mockResolvedValueOnce({ ok: false, refusal: 'not_entitled' })
				.mockRejectedValueOnce(new Error('Failed to fetch'))
				.mockResolvedValue({
					ok: true,
					value: { accessToken: 'ok', expiresAt: Date.now() + HOUR },
				});
			const h = started(device, { client: presenting(token) });
			await reaches(h.scheduler, 'attention');
			// The server out of reach, which is retried, and still the last word.
			await h.scheduler.syncNow();
			expect(h.scheduler.status()).toMatchObject({
				phase: 'retrying',
				refusal: 'not_entitled',
			});
			await device.keepElsewhere('c1', {
				accessToken: 'from-another-tab',
				expiresAt: Date.now() + 10 * HOUR,
			});
			const pulls = h.remote.pulls();

			await h.scheduler.sessionFor('c1')?.provider.list('');
			await quiet();

			expect(h.scheduler.status().refusal).toBeUndefined();
			expect(h.remote.pulls()).toBe(pulls);
			expect(h.env.pending()).toEqual([BACKOFF]);
		});

		it("says the server's refusal, not the provider's, where it came after a renewal that went through", async () => {
			const device = await bound();
			const expiresAt = Date.now() + HOUR;
			const token = vi
				.fn<ApiClient['token']>()
				.mockResolvedValueOnce({ ok: true, value: { accessToken: 't1', expiresAt } })
				.mockResolvedValueOnce({ ok: true, value: { accessToken: 't2', expiresAt } })
				.mockResolvedValueOnce({ ok: false, refusal: 'not_entitled' })
				.mockResolvedValue({ ok: true, value: { accessToken: 't4', expiresAt } });
			const theRemote = remote();
			theRemote.rejected.add('t1');
			const uses = new Map<string, number>();
			const held = deferred();
			const h = started(device, {
				client: presenting(token),
				createProvider: (input) =>
					theRemote.factory({
						...input,
						getAccessToken: async () => {
							const got = await input.getAccessToken();
							const used = (uses.get(got) ?? 0) + 1;
							uses.set(got, used);
							// The renewal goes through and its run fails for something
							// else; the next finds the provider no longer takes it, and
							// the server will not renew it.
							if (got === 't2' && used === 1)
								throw new Error('503 Service Unavailable');
							if (got === 't2') theRemote.rejected.add('t2');
							// The run after that, held as it has a token.
							if (got === 't4') await held.promise;
							return got;
						},
					}),
			});
			await reaches(h.scheduler, 'retrying');
			h.env.advance(BACKOFF);
			await reaches(h.scheduler, 'attention');
			expect(h.scheduler.status().refusal).toBe('not_entitled');

			h.env.fire('focus');
			await vi.waitFor(() => {
				expect(uses.get('t4')).toBe(1);
			});
			await Promise.resolve();

			// A token had answers the server; the provider never refused one the
			// run had just been given.
			expect(h.scheduler.status()).toMatchObject({ phase: 'syncing' });
			expect(h.scheduler.status().refusal).toBeUndefined();
			held.resolve();
			await reaches(h.scheduler, 'idle');
		});

		it('does not sync again where what a token was refused outside a run is only refused again', async () => {
			const device = await bound();
			const token = vi
				.fn<ApiClient['token']>()
				.mockResolvedValueOnce({ ok: false, refusal: 'not_entitled' })
				.mockResolvedValue({ ok: false, refusal: 'credential_revoked' });
			const h = started(device, { client: presenting(token) });
			await reaches(h.scheduler, 'attention');

			await h.scheduler
				.sessionFor('c1')
				?.provider.list('')
				.catch(() => undefined);
			await quiet();

			expect(h.scheduler.status()).toMatchObject({
				phase: 'attention',
				refusal: 'credential_revoked',
			});
			expect(token).toHaveBeenCalledTimes(2);
		});

		it.each([
			['kept detached', true],
			// Never seen detached: the source is gone in one step.
			['with nothing kept', false],
		])('lets what stood against a connection go once it is let go, %s', async (_, unsent) => {
			const device = await bound();
			const token = vi.fn<ApiClient['token']>(() =>
				Promise.resolve({ ok: false, refusal: 'credential_revoked' })
			);
			const h = started(device, { client: presenting(token) });
			await reaches(h.scheduler, 'attention');
			await device.letGo('c1', { unsent });
			await reaches(h.scheduler, 'local');

			// Connected again, and offline before its server is asked.
			h.env.state.online = false;
			await device.bind('c1');

			await reaches(h.scheduler, 'offline');
			expect(h.scheduler.status().refusal).toBeUndefined();
		});

		it('syncs once where the run that asks again has the token that answers what stood', async () => {
			const device = await bound();
			const token = vi
				.fn<ApiClient['token']>()
				.mockResolvedValueOnce({ ok: false, refusal: 'credential_revoked' })
				.mockResolvedValue({
					ok: true,
					value: { accessToken: 'ok', expiresAt: Date.now() + HOUR },
				});
			const h = started(device, { client: presenting(token) });
			await reaches(h.scheduler, 'attention');
			const before = h.remote.pulls();

			h.env.fire('focus');
			await reaches(h.scheduler, 'idle');
			await quiet();

			// The run goes on with the token it had, and nothing it did was stopped
			// for the refusal.
			expect(h.remote.pulls()).toBe(before + 1);
		});

		it('runs once, not again and again, where each token had is followed by a refusal', async () => {
			const device = await bound();
			const asked = cell(0);
			const token = vi.fn<ApiClient['token']>(() => {
				asked.current += 1;
				return Promise.resolve(
					asked.current % 2 === 1
						? { ok: false, refusal: 'not_entitled' }
						: {
								ok: true,
								value: {
									accessToken: `t${asked.current}`,
									expiresAt: Date.now() + HOUR,
								},
							}
				);
			});
			const h = started(device, { client: presenting(token) });
			await reaches(h.scheduler, 'attention');
			// Every token minted is one the provider will not take.
			Array.from({ length: 20 }, (_, i) => `t${2 * (i + 1)}`).forEach((minted) => {
				h.remote.rejected.add(minted);
			});

			h.env.fire('focus');
			await reaches(h.scheduler, 'attention');
			await quiet();

			// The token, which answered what stood, and the renewal, refused again.
			expect(token).toHaveBeenCalledTimes(3);
			expect(h.scheduler.status().refusal).toBe('not_entitled');
		});

		it('leaves a provider asking for room its wait, after a run in which a refusal was answered', async () => {
			const device = await bound();
			const token = vi
				.fn<ApiClient['token']>()
				.mockResolvedValueOnce({ ok: false, refusal: 'credential_revoked' })
				.mockResolvedValue({
					ok: true,
					value: { accessToken: 'ok', expiresAt: Date.now() + HOUR },
				});
			const h = started(device, { client: presenting(token) });
			await reaches(h.scheduler, 'attention');
			const asked = cell(0);
			h.remote.fake.setFault((call) => {
				if (call.op !== 'changes') return undefined;
				asked.current += 1;
				return new RateLimitError('slow down', 30_000);
			});

			h.env.fire('focus');
			await reaches(h.scheduler, 'retrying');
			await quiet();

			expect(asked.current).toBe(1);
			expect(h.env.pending()).toEqual([30_000]);
		});

		it('says nothing of what stood against one connection about the next', async () => {
			const device = await bound();
			const token = vi
				.fn<ApiClient['token']>()
				.mockResolvedValueOnce({ ok: false, refusal: 'credential_revoked' })
				.mockResolvedValue({
					ok: true,
					value: { accessToken: 'ok', expiresAt: Date.now() + HOUR },
				});
			const h = started(device, { client: presenting(token) });
			await reaches(h.scheduler, 'attention');
			const said: SchedulerStatus[] = [];
			h.scheduler.subscribe((status) => {
				said.push(status);
			});

			await device.bind('c2');

			await reaches(h.scheduler, 'idle');
			expect(said.filter((status) => status.refusal !== undefined)).toEqual([]);
		});

		it('says nothing more of a connection no longer shown, whatever its server answers', async () => {
			const device = await bound();
			const held = deferred();
			const minted = {
				ok: true,
				value: { accessToken: 'ok', expiresAt: Date.now() + HOUR },
			} as const;
			const token = vi
				.fn<ApiClient['token']>()
				.mockResolvedValueOnce({ ok: false, refusal: 'credential_revoked' })
				// The one asked again, which answers once another connection is shown.
				.mockImplementationOnce(async () => {
					await held.promise;
					return minted;
				})
				.mockResolvedValue(minted);
			const h = started(device, { client: presenting(token) });
			await reaches(h.scheduler, 'attention');
			h.env.fire('focus');
			await vi.waitFor(() => {
				expect(token).toHaveBeenCalledTimes(2);
			});
			await device.bind('c2');
			await reaches(h.scheduler, 'idle');
			const said: SchedulerStatus[] = [];
			h.scheduler.subscribe((status) => {
				said.push(status);
			});

			held.resolve();
			await quiet();

			expect(said).toEqual([]);
		});

		it('says nothing more of a connection let go, whatever its server answers once it is connected again', async () => {
			const device = await bound();
			const held = deferred();
			const minted = {
				ok: true,
				value: { accessToken: 'ok', expiresAt: Date.now() + HOUR },
			} as const;
			const token = vi
				.fn<ApiClient['token']>()
				.mockResolvedValueOnce({ ok: false, refusal: 'credential_revoked' })
				// The one asked again, which answers once it is connected again.
				.mockImplementationOnce(async () => {
					await held.promise;
					return minted;
				})
				.mockResolvedValue(minted);
			const h = started(device, { client: presenting(token) });
			await reaches(h.scheduler, 'attention');
			h.env.fire('focus');
			await vi.waitFor(() => {
				expect(token).toHaveBeenCalledTimes(2);
			});
			await device.letGo('c1');
			await reaches(h.scheduler, 'local');
			await quiet();
			const pulls = h.remote.pulls();
			// Its run waits on the lock the one let go still holds, until it
			// has its answer.
			await device.bind('c1');

			held.resolve();
			await reaches(h.scheduler, 'idle');
			await quiet();

			// The run let go, which goes on with its answer as far as its aborted
			// pull, and the one connected again: nothing after them.
			expect(h.remote.pulls()).toBe(pulls + 2);
		});

		it('retries when the token server cannot be reached', async () => {
			const device = await bound();
			const token = vi.fn<ApiClient['token']>(() =>
				Promise.reject(new TypeError('Failed to fetch'))
			);
			const h = started(device, { client: presenting(token) });

			await reaches(h.scheduler, 'retrying');

			expect(h.env.pending()).toEqual([BACKOFF]);
		});

		it('asks for attention over an op that keeps failing, and keeps pulling', async () => {
			const device = await bound();
			const note = await device.create('c1', 'Stuck', '');
			const h = started(device, { maxAttempts: 3 });
			await reaches(h.scheduler, 'idle');
			await device.edit('c1', note.id, 'more\n');
			h.remote.fake.setFault((call) => (call.op === 'write' ? new Error('nope') : undefined));
			h.env.state.now += 1000;

			await [1, 2, 3, 4].reduce(async (prior) => {
				await prior;
				await nextTimer(h);
			}, Promise.resolve());

			expect(h.scheduler.status()).toMatchObject({
				phase: 'attention',
				lastSyncAt: h.env.state.now,
			});
			expect(h.env.pending()).toEqual([INTERVAL]);
		});

		it('gives an op as many tries as its store allows, unless told otherwise', async () => {
			const device = await bound();
			const tries = device.store.maxAttempts;
			const note = await device.create('c1', 'Stuck', '');
			const h = started(device);
			await reaches(h.scheduler, 'idle');
			await device.edit('c1', note.id, 'more\n');
			h.remote.fake.setFault((call) => (call.op === 'write' ? new Error('nope') : undefined));

			const phases = await Array.from({ length: tries + 1 }).reduce<Promise<SyncPhase[]>>(
				async (prior) => {
					const seen = await prior;
					await nextTimer(h);
					return [...seen, h.scheduler.status().phase];
				},
				Promise.resolve([])
			);

			expect(phases).toEqual([...Array<SyncPhase>(tries).fill('retrying'), 'attention']);
		});

		describe('reading everything again', () => {
			it('discards the cursor, keeps the folder, and scans', async () => {
				const device = await bound();
				const note = await device.create('c1', 'Plan', 'one\n');
				const h = started(device);
				await reaches(h.scheduler, 'idle');
				// The sync after the first asks with the stored cursor.
				await h.scheduler.syncNow();
				const documents = device.store.syncStore('c1');
				expect(await documents.cursor()).toBeDefined();
				expect(h.remote.cursors.at(-1)).toBeDefined();
				const roots = () =>
					h.remote.fake.callLog().filter((call) => call.op === 'ensureRoot').length;
				const found = roots();

				await h.scheduler.resync();

				// `undefined` is a full scan: everything read again.
				expect(h.remote.cursors.at(-1)).toBeUndefined();
				// The app folder is the same folder; finding it again buys nothing.
				expect(await device.store.needsRoot('c1')).toBe(false);
				expect(roots()).toBe(found);
				// Defined again, so the next sync is an ordinary one — but not
				// necessarily a different string: a cursor names the state the scan
				// ended at, and nothing here changed while it ran.
				expect(await documents.cursor()).toBeDefined();
				expect(h.scheduler.status().phase).toBe('idle');
				expect(h.remote.fake.contentAt(note.path)).toContain('one');
			});

			it('waits for a run already at the network, whose cursor would land on top of ours', async () => {
				// The held run is mid-round with a cursor of its own, and writes it
				// back when that round lands. Clearing outside the lock, the clear
				// happens first and is then undone — and the user is told the sync
				// succeeded, so the re-scan they asked for never happens and never
				// says so. Inside it, the held run finishes and ours is the last word.
				const device = await bound();
				const h = started(device);
				await reaches(h.scheduler, 'idle');
				await h.scheduler.syncNow();
				expect(await device.store.syncStore('c1').cursor()).toBeDefined();

				const held = deferred();
				h.remote.gate.set('changes', held.promise);
				const arrived = h.remote.gated();
				const inFlight = h.scheduler.syncNow();
				await vi.waitFor(() => {
					expect(h.remote.gated()).toBe(arrived + 1);
				});
				const mark = h.remote.cursors.length;

				const rescan = h.scheduler.resync();
				h.remote.gate.delete('changes');
				held.resolve();
				await Promise.all([inFlight, rescan]);

				// A full scan, after the held run's round and whatever it wrote.
				expect(h.remote.cursors.slice(mark)).toContain(undefined);
				expect(h.scheduler.status().phase).toBe('idle');
			});

			describe('with a file listed as not UTF-8 text', () => {
				/** "café" as Latin-1: `0xE9` alone is not a UTF-8 sequence. */
				const LATIN1 = new Uint8Array([0x63, 0x61, 0x66, 0xe9, 0x0a]);

				/** Synced, with one such file on the remote and listed for the panel. */
				const listing = async () => {
					const device = await bound();
					const h = started(device);
					await reaches(h.scheduler, 'idle');
					const path = `old${device.app.document.extension}`;
					const file = h.remote.fake.plantBytes(path, LATIN1);
					await h.scheduler.syncNow();
					const documents = device.store.syncStore('c1');
					const listed = [{ remoteId: file.remoteId, path }];
					expect(await documents.unreadable()).toEqual(listed);
					return { documents, h, file, listed };
				};

				it('keeps it listed through a re-scan that finds the file still there', async () => {
					const { documents, h, listed } = await listing();

					await h.scheduler.resync();

					expect(h.remote.cursors.at(-1)).toBeUndefined();
					expect(await documents.unreadable()).toEqual(listed);
				});

				it('keeps it listed while the re-scan cannot finish, and lets the scan that does decide', async () => {
					// Dropping the cursor drops nothing else. A notice blanked when the
					// scan starts is a notice lost for as long as the device is offline.
					const { documents, h, file, listed } = await listing();
					await h.remote.fake.delete(file);
					h.remote.fake.setFault((call) =>
						call.op === 'changes' ? new Error('offline') : undefined
					);

					await h.scheduler.resync();

					expect(await documents.cursor()).toBeUndefined();
					expect(await documents.unreadable()).toEqual(listed);

					h.remote.fake.setFault(undefined);
					await h.scheduler.syncNow();

					expect(await documents.cursor()).toBeDefined();
					expect(await documents.unreadable()).toEqual([]);
				});
			});

			it('does nothing at all with no connection', async () => {
				const { scheduler, remote: theRemote } = started(await makeDevice());

				await scheduler.resync();

				expect(theRemote.pulls()).toBe(0);
				expect(scheduler.status().phase).toBe('local');
			});
		});

		describe('a provider asking for room', () => {
			/** Idle, with the next `changes` answering a rate limit. */
			const throttled = async (retryAfterMs?: number) => {
				const device = await bound();
				const h = started(device);
				await reaches(h.scheduler, 'idle');
				h.remote.fake.setFault((call) =>
					call.op === 'changes'
						? new RateLimitError('slow down', retryAfterMs)
						: undefined
				);
				return h;
			};

			it('waits as long as it was asked to, not only as long as it would have', async () => {
				const h = await throttled(30_000);

				await h.scheduler.syncNow();

				expect(h.scheduler.status().phase).toBe('retrying');
				// The provider is the only party that knows when it will serve us.
				expect(h.env.pending()).toEqual([30_000]);
			});

			it('does not come back sooner than its own backoff', async () => {
				// A wait of a second on the umpteenth failure in a row is not an
				// invitation to come straight back.
				const h = await throttled(1000);

				await h.scheduler.syncNow();

				expect(h.env.pending()).toEqual([BACKOFF]);
			});

			it('uses its own backoff when nothing was said', async () => {
				const h = await throttled();

				await h.scheduler.syncNow();

				expect(h.env.pending()).toEqual([BACKOFF]);
			});

			it('caps a wait no user could make sense of', async () => {
				// Drive's daily quota says "tomorrow". Coming back in a quarter of an
				// hour costs one refused request, and it says so again.
				const h = await throttled(24 * HOUR);

				await h.scheduler.syncNow();

				expect(h.env.pending()).toEqual([15 * 60_000]);
			});

			it('never gives up on an op the provider would not look at', async () => {
				// Counted like any other failure, a throttled write would be blocked
				// after `maxAttempts` throttles and the user told their note cannot
				// be sent — about a write the remote never saw.
				const device = await bound();
				const note = await device.create('c1', 'Plan', 'one\n');
				const h = started(device, { maxAttempts: 2 });
				await vi.waitFor(() => {
					expect(h.remote.fake.contentAt(note.path)).toContain('one');
				});
				await reaches(h.scheduler, 'idle');
				await device.edit('c1', note.id, 'two\n');
				h.remote.fake.setFault((call) =>
					call.op === 'write' ? new RateLimitError('slow down', 1000) : undefined
				);

				const phases = await [1, 2, 3, 4].reduce<Promise<SyncPhase[]>>(async (prior) => {
					const seen = await prior;
					await nextTimer(h);
					return [...seen, h.scheduler.status().phase];
				}, Promise.resolve([]));

				expect(phases).toEqual(Array<SyncPhase>(4).fill('retrying'));
				expect(
					(await device.store.syncStore('c1').pendingOps()).map((op) => op.attempts)
				).toEqual([0]);
				expect(h.scheduler.status().stuck).toBeUndefined();

				// And it lands the moment the provider stops saying no.
				h.remote.fake.setFault(undefined);
				await nextTimer(h);
				expect(h.remote.fake.contentAt(note.path)).toContain('two');
			});
		});

		describe('an op that has failed too often', () => {
			const blockedHarness = async (options: Partial<ScheduleOptions> = {}) => {
				const device = await bound();
				const note = await device.create('c1', 'Stuck', 'one\n');
				const h = started(device, { maxAttempts: 2, ...options });
				await vi.waitFor(() => {
					expect(h.remote.fake.contentAt(note.path)).toContain('one');
				});
				await reaches(h.scheduler, 'idle');
				await device.edit('c1', note.id, 'two\n');
				h.remote.fake.setFault((call) =>
					call.op === 'write' ? new Error('503') : undefined
				);
				await [1, 2, 3].reduce(async (prior) => {
					await prior;
					await nextTimer(h);
				}, Promise.resolve());
				expect(h.scheduler.status().phase).toBe('attention');
				// The outage ends.
				h.remote.fake.setFault(undefined);
				return { ...h, note };
			};

			it('says which op it is, so the UI can name it', async () => {
				// "Some changes could not be sent" leaves the user nothing to act on,
				// and the queue is ordered, so this op is why the rest are waiting.
				const h = await blockedHarness();

				expect(h.scheduler.status().stuck).toEqual({
					op: 'write',
					path: h.note.path,
					noteId: h.note.id,
					attempts: 2,
					error: '503',
				});
			});

			describe('with a file waiting to go up', () => {
				/** A sent note, then a file added to it and an edit, both given up on. */
				const givenUp = async (ops: readonly string[]) => {
					const device = await bound();
					const note = await device.create('c1', 'Stuck', 'one\n');
					const h = started(device, { maxAttempts: 2 });
					await vi.waitFor(() => {
						expect(h.remote.fake.contentAt(note.path)).toContain('one');
					});
					await reaches(h.scheduler, 'idle');
					// Queued ahead of the edit's write, as an upload is.
					await device.attach('c1', note.id, 'a.png', new TextEncoder().encode('a'));
					await device.edit('c1', note.id, 'two\n');
					// Failed as often as they may be, through the store.
					const documents = device.store.syncStore('c1');
					const given = (await documents.pendingOps()).filter((op) =>
						ops.includes(op.op)
					);
					await given.reduce(async (prior, op) => {
						await prior;
						await documents.failOp(op.seq, '503');
						await documents.failOp(op.seq, '503');
					}, Promise.resolve());
					await focused(h);
					expect(h.scheduler.status().phase).toBe('attention');
					return { ...h, note };
				};

				it('names the op that stopped the queue, not an upload stepped over ahead of it', async () => {
					// The engine steps over an upload and stops at the write, so the
					// write is why everything else is waiting.
					const h = await givenUp(['upload', 'write']);

					expect(h.scheduler.status().stuck).toMatchObject({
						op: 'write',
						path: h.note.path,
					});
				});

				it('names the upload when it is all that has been given up on', async () => {
					const h = await givenUp(['upload']);

					expect(h.remote.fake.contentAt(h.note.path)).toContain('two');
					expect(h.scheduler.status().stuck).toMatchObject({ op: 'upload', attempts: 2 });
				});
			});

			it('says nothing is stuck once the op is being tried again', async () => {
				const h = await blockedHarness();

				await h.scheduler.syncNow();

				expect(h.scheduler.status()).toMatchObject({ phase: 'idle' });
				expect(h.scheduler.status().stuck).toBeUndefined();
			});

			it('stays named through a run that failed without releasing anything', async () => {
				// `status().stuck` says what the queue holds, not what the last
				// publish was about. A run that never got as far as the queue —
				// this one fails on `changes` — changed nothing about it, so the op
				// is still out of attempts and still named. (The panel shows the
				// vague message at `retrying` either way; this is about `status()`,
				// which is the scheduler's public answer.)
				const h = await blockedHarness();
				h.remote.fake.setFault((call) =>
					call.op === 'changes' ? new Error('503') : undefined
				);

				// The minute's sync, which never gets as far as the queue.
				await nextTimer(h);

				expect(h.scheduler.status().phase).toBe('retrying');
				expect(h.scheduler.status().stuck).toMatchObject({ path: h.note.path });
			});

			it('is no longer named once the user has given it its attempts back', async () => {
				// "Sync now" resets every op's attempts, so "after 2 tries" stops
				// being true the moment it is pressed. The vague message is the
				// accurate one until a run finds the op out of attempts again.
				const h = await blockedHarness();
				h.remote.fake.setFault((call) =>
					call.op === 'write' ? new Error('503') : undefined
				);

				await h.scheduler.syncNow();

				expect(h.scheduler.status().phase).toBe('retrying');
				expect(h.scheduler.status().stuck).toBeUndefined();
			});

			it('is not still named while the next sync runs, or once it lands', async () => {
				// `stuck` describes the queue the last run found, and every other
				// field is carried forward by the publish that follows. Carried with
				// them it would sit under "Syncing…" and under "Synced".
				const h = await blockedHarness();
				const seen: (string | undefined)[] = [];
				const stop = h.scheduler.subscribe((status) => {
					if (status.phase === 'syncing') seen.push(status.stuck?.path);
				});

				await h.scheduler.syncNow();
				stop();

				expect(seen.length).toBeGreaterThan(0);
				expect(seen).toEqual(seen.map(() => undefined));
				expect(h.scheduler.status()).toMatchObject({ phase: 'idle' });
				expect(h.scheduler.status().stuck).toBeUndefined();
			});

			it('is given its attempts back by a re-scan', async () => {
				const h = await blockedHarness();

				await h.scheduler.resync();

				expect(h.scheduler.status().phase).toBe('idle');
				expect(h.scheduler.status().stuck).toBeUndefined();
				expect(h.remote.fake.contentAt(h.note.path)).toContain('two');
			});

			it('stays blocked for a sync nobody asked for', async () => {
				const h = await blockedHarness();

				await focused(h);

				expect(h.scheduler.status().phase).toBe('attention');
				expect(h.remote.fake.contentAt(h.note.path)).toContain('one');
			});

			it('is tried again when the user asks', async () => {
				const h = await blockedHarness();

				await h.scheduler.syncNow();

				expect(h.scheduler.status().phase).toBe('idle');
				expect(h.remote.fake.contentAt(h.note.path)).toContain('two');
			});

			it('is tried again when the network comes back', async () => {
				const h = await blockedHarness();

				h.env.fire('online');

				await vi.waitFor(() => {
					expect(h.remote.fake.contentAt(h.note.path)).toContain('two');
				});
				await reaches(h.scheduler, 'idle');
			});

			it('is given the full while again the next time it blocks', async () => {
				const h = await blockedHarness({ blockedRetryMs: 3 * INTERVAL });
				await h.scheduler.syncNow();
				expect(h.scheduler.status().phase).toBe('idle');

				// Long after, it blocks again.
				h.env.state.now += 10 * INTERVAL;
				await h.device.edit('c1', h.note.id, 'three\n');
				h.remote.fake.setFault((call) =>
					call.op === 'write' ? new Error('503') : undefined
				);
				await [1, 2, 3].reduce(async (prior) => {
					await prior;
					await nextTimer(h);
				}, Promise.resolve());
				expect(h.scheduler.status().phase).toBe('attention');
				h.remote.fake.setFault(undefined);

				await focused(h);

				expect(h.remote.fake.contentAt(h.note.path)).toContain('two');
				expect(h.scheduler.status().phase).toBe('attention');
			});

			it('is tried again on its own after a while, pulling meanwhile', async () => {
				const h = await blockedHarness({ blockedRetryMs: 3 * INTERVAL });
				const pulls = h.remote.pulls();

				const minute = async () => {
					h.env.advance(INTERVAL);
					await vi.waitFor(() => {
						expect(h.scheduler.status().phase).not.toBe('syncing');
					});
					await quiet();
				};
				await minute();
				await minute();
				expect(h.remote.fake.contentAt(h.note.path)).toContain('one');
				expect(h.remote.pulls()).toBeGreaterThanOrEqual(pulls + 2);

				await minute();

				await vi.waitFor(() => {
					expect(h.remote.fake.contentAt(h.note.path)).toContain('two');
				});
				await reaches(h.scheduler, 'idle');
			});
		});

		it('records a pull that reached the end even when the push after it fails', async () => {
			const device = await bound();
			const note = await device.create('c1', 'Plan', '');
			const h = started(device);
			await reaches(h.scheduler, 'idle');
			await device.edit('c1', note.id, 'more\n');
			h.remote.fake.setFault((call) => (call.op === 'write' ? new Error('503') : undefined));
			h.env.state.now += 5000;

			await h.scheduler.syncNow();

			expect(h.scheduler.status()).toMatchObject({
				phase: 'retrying',
				lastSyncAt: h.env.state.now,
			});
			expect(await device.lastSyncAt('c1')).toBe(h.env.state.now);
		});

		it('keeps reporting conflict copies, including those of a sync whose push failed', async () => {
			const device = await bound();
			const note = await device.create('c1', 'Plan', 'one\n');
			const h = started(device);
			const documents = device.store.syncStore('c1');
			await vi.waitFor(async () => {
				expect((await documents.noteById(note.id))?.dirty).toBe(false);
			});
			await reaches(h.scheduler, 'idle');
			const version = h.remote.fake
				.snapshot()
				.find((entry) => entry.path === note.path)?.version;

			// Edited elsewhere, and here, before either syncs.
			await h.remote.fake.write(note.path, fileOf(device, 'remote\n', note.id), {
				expectedVersion: version,
			});
			await device.edit('c1', note.id, 'local\n');
			h.remote.fake.setFault((call) => (call.op === 'write' ? new Error('503') : undefined));
			await h.scheduler.syncNow();

			const copies = (await documents.allNotes())
				.filter((row) => row.path.includes('(conflict'))
				.map((row) => row.path);
			expect(copies).toHaveLength(1);
			expect(h.scheduler.status()).toMatchObject({ phase: 'retrying', conflicts: copies });

			h.remote.fake.setFault(undefined);
			await h.scheduler.syncNow();
			expect(h.scheduler.status()).toMatchObject({ phase: 'idle', conflicts: copies });
		});

		it('makes one note of edits here and elsewhere when it is handed a merge', async () => {
			const device = await bound();
			const note = await device.create('c1', 'Plan', 'one\n');
			// What the merge makes of the two is the app's, whatever its documents
			// are; the scheduler's part is to hand it both and keep its answer. An
			// app may pass no merge (`SyncSchedulerOptions.merge`).
			const merged = fileOf(device, 'one\ntheirs\nmine\n', note.id);
			const theirs = fileOf(device, 'one\ntheirs\n', note.id);
			const mine = cell<string | undefined>(undefined);
			// An answer only for this note's two sides as they are, and none, as a
			// merge says it cannot make one, for anything else: both sides holding
			// it at the end says the call that was kept had them.
			const merge = ({ path, local, remote }: MergeInput) =>
				path === note.path && local === mine.current && remote === theirs
					? merged
					: undefined;
			const h = started(device, { merge });
			const documents = device.store.syncStore('c1');
			await vi.waitFor(async () => {
				expect((await documents.noteById(note.id))?.dirty).toBe(false);
			});
			await reaches(h.scheduler, 'idle');
			const version = h.remote.fake
				.snapshot()
				.find((entry) => entry.path === note.path)?.version;

			// Edited elsewhere, and here, before either syncs.
			await h.remote.fake.write(note.path, theirs, { expectedVersion: version });
			await device.edit('c1', note.id, 'one\nmine\n');
			mine.current = (await documents.noteById(note.id))?.content;
			await h.scheduler.syncNow();

			expect(h.scheduler.status()).toMatchObject({ phase: 'idle', conflicts: [] });
			expect(h.remote.fake.contentAt(note.path)).toBe(merged);
			expect(await documents.noteById(note.id)).toMatchObject({
				content: merged,
				dirty: false,
			});
			expect(await documents.allNotes()).toHaveLength(1);
		});

		it('retries a token server that cannot be reached after it refused', async () => {
			const device = await bound();
			const token = vi
				.fn<ApiClient['token']>()
				.mockResolvedValueOnce({ ok: false, refusal: 'reauthorize_required' })
				.mockRejectedValue(new TypeError('Failed to fetch'));
			const h = started(device, { client: presenting(token) });
			await reaches(h.scheduler, 'attention');

			await focused(h);

			// Retried, and still refused: the server has said nothing new.
			expect(h.scheduler.status()).toMatchObject({
				phase: 'retrying',
				refusal: 'reauthorize_required',
			});
			expect(h.env.pending()).toEqual([BACKOFF]);
		});

		it('goes back to retrying and refreshing once another tab has a token', async () => {
			const device = await bound();
			const token = vi
				.fn<ApiClient['token']>()
				.mockResolvedValueOnce({ ok: false, refusal: 'reauthorize_required' })
				.mockResolvedValue({
					ok: true,
					value: { accessToken: 'fresh', expiresAt: Date.now() + HOUR },
				});
			const h = started(device, { client: presenting(token) });
			await reaches(h.scheduler, 'attention');
			await device.keepElsewhere('c1', {
				accessToken: 'from-another-tab',
				expiresAt: Date.now() + 10 * HOUR,
			});
			await focused(h);
			expect(h.scheduler.status().phase).toBe('idle');

			h.remote.fake.setFault((call) =>
				call.op === 'changes' ? new Error('503') : undefined
			);
			await h.scheduler.syncNow();
			expect(h.scheduler.status().phase).toBe('retrying');
			expect(h.scheduler.status().refusal).toBeUndefined();
			expect(h.env.pending()).toEqual([BACKOFF]);

			h.remote.fake.setFault(undefined);
			h.remote.rejected.add('from-another-tab');
			await h.scheduler.syncNow();
			expect(h.scheduler.status().phase).toBe('idle');
			expect(h.remote.tokensUsed.at(-1)).toBe('fresh');
		});

		it('asks for attention, once, when a fresh token is refused before the sync starts', async () => {
			const device = await bound();
			const h = started(device);
			['t1', 't2', 't3', 't4'].forEach((token) => h.remote.rejected.add(token));

			await reaches(h.scheduler, 'attention');
			await quiet();

			expect(h.scheduler.status().error).toBe('authorization required');
			expect(h.env.pending()).toEqual([]);
			expect(h.server.token).toHaveBeenCalledTimes(2);
		});

		it('asks for attention over a provider it has no adapter for', async () => {
			const device = await bound();
			const h = started(device, { createProvider: () => undefined });

			await reaches(h.scheduler, 'attention');

			expect(h.server.token).not.toHaveBeenCalled();
			// In no words of its own: the app knows which providers it syncs, and
			// says so (`statusWords.ts`).
			expect(h.scheduler.status().error).toBeUndefined();
		});
	});
};
