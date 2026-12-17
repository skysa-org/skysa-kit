import { describe, expect, it } from 'vitest';

import { dropboxOAuth } from '../src/oauth/dropbox.js';
import type { FetchLike } from '../src/oauth/types.js';

const answering =
	(body: string): FetchLike =>
	() =>
		Promise.resolve(new Response(body, { status: 200 }));

const nameFrom = (body: string): Promise<string> =>
	dropboxOAuth.accountName(answering(body), { accessToken: 'a', expiresAt: 0 });

describe("Dropbox's account name", () => {
	it('is the person and their email, else whichever of them there is', async () => {
		expect(await nameFrom('{"email":"a@b.c","name":{"display_name":"A"}}')).toBe('A (a@b.c)');
		expect(await nameFrom('{"email":"a@b.c"}')).toBe('a@b.c');
		expect(await nameFrom('{"name":{"display_name":"A"}}')).toBe('A');
	});

	it('names the team, so two accounts that share an email are told apart', async () => {
		const work = await nameFrom(
			'{"email":"a@b.c","name":{"display_name":"A"},"team":{"id":"dbtid:1","name":"Acme"}}'
		);
		const other = await nameFrom(
			'{"email":"a@b.c","name":{"display_name":"A"},"team":{"id":"dbtid:2","name":"Beta"}}'
		);
		const personal = await nameFrom('{"email":"a@b.c","name":{"display_name":"A"}}');
		expect(work).toBe('A (a@b.c) · Acme');
		expect(other).toBe('A (a@b.c) · Beta');
		expect(new Set([work, other, personal]).size).toBe(3);
	});

	it('keeps the team when it has nothing else, and passes over a team that is not one', async () => {
		expect(await nameFrom('{"team":{"name":"Acme"}}')).toBe('Dropbox · Acme');
		expect(await nameFrom('{"email":"a@b.c","team":"Acme"}')).toBe('a@b.c');
		expect(await nameFrom('{"email":"a@b.c","team":{"name":""}}')).toBe('a@b.c');
	});

	// Checked, not cast (skysa-notes#450): what is not a name is passed over, never stored.
	it('passes over a field that is not a name, and falls back rather than failing', async () => {
		expect(await nameFrom('{"email":"","name":{"display_name":"A"}}')).toBe('A');
		expect(await nameFrom('{"email":5,"name":"A"}')).toBe('Dropbox');
		expect(await nameFrom('{"email":"a@b.c","name":{"display_name":7}}')).toBe('a@b.c');
		expect(await nameFrom('null')).toBe('Dropbox');
		expect(await nameFrom('not json')).toBe('Dropbox');
	});
});
