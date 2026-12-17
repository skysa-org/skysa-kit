import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { plugin } from '../plugin.js';
import { bad, blind, tester, ts } from './tester.js';

const root = join(import.meta.dirname, '..');
const at = (path) => join(root, path);

const own = [
	'plugin.js',
	'guard.js',
	...readdirSync(at('rules')).map((name) => `rules/${name}`),
].map((path) => ({ code: readFileSync(at(path), 'utf8'), filename: at(path) }));

const HINT = 'Record why in docs/decisions/.';
const ending = (code, pattern, options = []) => ({
	code,
	filename: 'src/a.tsx',
	options,
	errors: [{ message: pattern }],
});

const comment = (code, n = 1, messageId = 'comment', extra = {}) => bad(code, messageId, n, extra);

tester.run('no-comments', plugin.rules['no-comments'], {
	valid: [
		...own,
		ts('/** What it is. */\nexport const a = 1;'),
		ts(
			'/**\n * Many\n * lines.\n */\nexport interface A {\n\t/** A member. */\n\treadonly a: string;\n\t/** Another. */\n\tb(): void;\n}'
		),
		ts('/** Doc. */\nexport type A = { /** In. */ a: { /** Deep. */ b: 1 } };'),
		ts('/** Doc. */\nexport class A {\n\t/** P. */\n\ta = 1;\n\t/** M. */\n\tm() {}\n}'),
		ts('/** Doc. */\nexport enum E {\n\t/** One. */\n\tA,\n}'),
		ts('/** Doc. */\nexport default function f() {}'),
		ts("/** Doc. */\nexport * from './a.js';"),
		ts('/** Doc. */\nconst a = 1;\nexport { a };'),
		ts('/** Doc. */\nconst a = () => 1;\nexport default a;'),
		ts(
			'/** Doc. */\nexport function f(): void;\n/** Doc. */\nexport function f(a?: number): void {}'
		),
		ts('// eslint-disable-next-line no-console -- the only sink a Worker has\nconsole.log(1);'),
		ts('console.log(1); // eslint-disable-line no-console -- said why'),
		ts('/* eslint-disable no-console -- said why */\n/* eslint-enable no-console */'),
		ts('/* global process */\n/* eslint no-console: "off" */'),
		ts('// @ts-expect-error -- the type is wrong upstream\nconst a: number = "1";'),
		ts('// prettier-ignore\nconst a = [1,\n2];'),
		ts(
			'const a = import(/* @vite-ignore */ b);\nconst c = /* @__PURE__ */ d();\nconst e = /* #__PURE__ */ d();'
		),
		ts('/// <reference types="vite/client" />'),
		ts('// @vitest-environment jsdom\n/** @jsxImportSource react */'),
		ts('/* v8 ignore next 3 */\n/* istanbul ignore next */\n/* c8 ignore start */'),
		ts('// https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API\nconst a = 1;'),
		ts('/* https://a.example/x\n   https://b.example/y */'),
		ts('/** https://learn.microsoft.com/en-us/graph/api/driveitem-delta */\nconst a = 1;'),
		ts('#!/usr/bin/env node\nconst a = 1;', { filename: 'scripts/a.mjs' }),
		ts(
			'/** @type {number[]} */\nconst a = [];\n/**\n * @param {string} b\n * @returns {string}\n */\nconst f = (b) => b;',
			{ filename: 'scripts/a.mjs' }
		),
		ts(
			"/** @import { A } from './a.js' */\n/** @typedef {{ a: string }} B */\n/**\n * @template T\n * @param {T} [c=1]\n */\nconst g = (c) => c;",
			{ filename: 'scripts/a.mjs' }
		),
		ts('interface O {\n\t/** Doc. */\n\ta: string;\n}\nexport type { O };'),
		ts('class C {\n\t/** M. */\n\tm() {}\n}\nexport { C as D };'),
		ts('class C {\n\t/** P. */\n\tp = 1;\n}\nexport default C;'),
		ts('/* globals a, b: writable */\n/* exported a */\n/* eslint-enable */'),
		ts('// @ts-check\n/* @ts-nocheck */'),
		ts("const a = import(/* webpackChunkName: 'a' */ './a.js');"),
		ts('/* v8 ignore next -- @preserve */\nconst a = 1;'),
		ts('// keep-me: yes', { options: [{ directives: ['^keep-me:'] }] }),
		ts('/** Doc. */\n@dec export class A {}'),
		ts('// @ts-ignore the type is wrong upstream\nconst a: number = "1";'),
		ts('// @ts-expect-error: the type is wrong upstream\nconst a: number = "1";'),
		ts('/* eslint-enable no-console */'),
		ts(
			'// eslint-disable-next-line no-console --- the only sink a Worker has\nconsole.log(1);'
		),
		ts('/** Doc. */\n@dec export default class A {}'),
		ts('/** Doc. */\n@a()\n@b\nexport class A {}'),
		ts('/** Doc. */\nexport @dec class A {}'),
		ts('/** Doc. */\n@dec\nclass A {}\nexport { A };'),
		ts('export class B {\n\t/** M. */\n\t@d m() {}\n}'),
	],
	invalid: [
		comment('// A comment.\nconst a = 1;'),
		comment('// One comment\n// over three\n// lines.\nconst a = 1;', 3),
		comment('// One.\n\n// Two.\nconst a = 1; // Three.\n// Four, its own.', 4),
		comment('/* A block. */'),
		comment('/** On an internal. */\nconst a = 1;'),
		comment('/** Not directly on it. */\n\nexport const a = 1;'),
		comment('/** One. */\n/** Two, the only one on it. */\nexport const a = 1;'),
		comment('export const f = () => {\n\t/** Inside. */\n\tconst a = 1;\n\treturn a;\n};'),
		comment('export const o = {\n\t/** A property of a value. */\n\ta: 1,\n};'),
		comment('export const f = () =>\n\tclass {\n\t\t/** In a function. */\n\t\ta = 1;\n\t};'),
		comment('export type A =\n\t/** A constituent. */\n\t| { a: 1 }\n\t| { b: 2 };'),
		comment('interface A {\n\t/** Of an internal. */\n\ta: 1;\n}'),
		comment('/** On an internal. */\n@dec class A {}'),
		comment('// eslint-disable-next-line no-console\nconsole.log(1);', 1, 'reason'),
		comment('console.log(1); // eslint-disable-line no-console', 1, 'reason'),
		comment('/* eslint-disable no-console, no-alert */', 1, 'reason'),
		comment('// eslint-disable-next-line no-console --   \nconsole.log(1);', 1, 'reason'),
		comment('// @ts-expect-error\nconst a: number = "1";', 1, 'reason'),
		comment('// @ts-ignore\nconst a: number = "1";', 1, 'reason'),
		comment('/* @ts-expect-error: */\nconst a: number = "1";', 1, 'reason'),
		comment('// @ts-expect-error --\nconst a: number = "1";', 1, 'reason'),
		ending(
			'// @ts-expect-error\nconst a: number = "1";',
			/after the directive\. If the reason is a workaround, fix what the workaround is for instead\. Record why in docs\/decisions\/\.$/u,
			[{ hint: HINT }]
		),
		comment('class B {\n\t/** M. */\n\t@d m() {}\n}'),
		comment('export const a = <b>{/* In JSX. */}</b>;'),
		comment('// Why this is here:\n// https://example.com/docs\nconst a = 1;'),
		comment('// see https://example.com/docs for why'),
		comment('/** @type {number} */\nconst a = 1;'),
		comment('/** Says what. @param b it */\nconst f = (b: string) => b;'),
		comment('// global state\n// exported from here\n// eslint is a tool', 3),
		comment('/* eslint-disable-next-line */\nconsole.log(1);', 1, 'blanket'),
		comment(
			'// eslint-disable-next-line --- the clock is not ready\nsetTimeout(f, 1);',
			1,
			'blanket'
		),
		comment(
			'// eslint-disable-next-line skysa/no-timers -- only for now\nsetTimeout(f, 1);',
			1,
			'disable'
		),
		comment('/* eslint-disable no-console, skysa/no-effects */', 1, 'disable'),
		comment('/* eslint skysa/no-comments: "off" */', 1, 'disable'),
		comment('/* eslint "skysa/no-comments": 0, no-console: 0 */', 1, 'disable'),
		comment('// @ts-expect-errors are fine\n// prettier-ignored, this\n// TODO: later', 3),
		comment('/*\n * One.\n * Two.\n */', 4),
		comment('/* exported the same thing said another way */'),
		comment('/* global the timer below patches a race */'),
		comment('/* eslint-note the timer below patches a race */'),
		comment('// prettier-ignore because this explains a workaround'),
		comment('// @ts-check because of a workaround\n/* @ts-nocheck for now */', 2),
		comment(
			'// @jsx h because the runtime is late\n// @vitest-environment jsdom since it waits',
			2
		),
		comment("const a = import(/* webpackChunkName: the reason is here */ './a.js');"),
		comment('/* v8 ignore next because the race is rare */'),
		comment('/// <reference types="vite/client" /> needed until the race is fixed'),
		comment(
			'/** The workaround is explained here. @type {number} */\nconst a = 1;',
			1,
			'comment',
			{
				filename: 'scripts/a.mjs',
			}
		),
		comment(
			'/**\n * @returns {boolean} whether the race was won\n */\nconst f = () => true;',
			3,
			'comment',
			{
				filename: 'scripts/a.mjs',
			}
		),
		comment(
			'/**\n * What it does.\n * @param {string} b\n */\nconst f = (b) => b;',
			4,
			'comment',
			{
				filename: 'scripts/a.mjs',
			}
		),
		ending('// Why it is so.', /a vendor documentation URL\.$/u),
		ending(
			'// Why it is so.',
			/a vendor documentation URL\. Record why in docs\/decisions\/\.$/u,
			[{ hint: HINT }]
		),
		ending(
			'/* eslint-disable skysa/no-timers -- it is the clock */',
			/proposed and reviewed as one\. Record why in docs\/decisions\/\.$/u,
			[{ hint: HINT }]
		),
		ending(
			'// eslint-disable-next-line\nconsole.log(1);',
			/the architecture among them\. Record why in docs\/decisions\/\.$/u,
			[{ hint: HINT }]
		),
	],
});

const IGNORED = { message: /has no effect because you have 'noInlineConfig'/u };
const ignored = (code, ...messageIds) => ({
	code,
	filename: 'src/a.tsx',
	errors: [IGNORED, ...messageIds.map((messageId) => ({ messageId }))],
});

blind.run('no-comments, with inline config ignored', plugin.rules['no-comments'], {
	valid: [],
	invalid: [
		ignored(
			'// eslint-disable-next-line --- the clock is not ready\nsetTimeout(f, 1);',
			'blanket'
		),
		ignored('setTimeout(f, 1); // eslint-disable-line --- the clock is not ready', 'blanket'),
		ignored('/* eslint-disable --- why */\nsetTimeout(f, 1);', 'blanket'),
		ignored('/* eslint-disable -- */\nsetTimeout(f, 1);', 'blanket'),
		ignored('/* eslint-disable , */\nsetTimeout(f, 1);', 'blanket', 'comment'),
		ignored("/* eslint-disable '' */\nsetTimeout(f, 1);", 'blanket', 'comment'),
		ignored(
			'// eslint-disable-next-line skysa/no-timers --- why\nsetTimeout(f, 1);',
			'disable'
		),
	],
});
