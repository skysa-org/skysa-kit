const RULE = String.raw`["']?[\w@/-]+["']?`;
const RULES = String.raw`(?:\s+${RULE}(?:\s*,\s*${RULE})*)?`;
const REASON = String.raw`(?:\s+-{2,}(?:\s[\s\S]*)?)?`;
const NAME = String.raw`[A-Za-z_$][\w$]*`;
const GLOBAL = String.raw`${NAME}(?:\s*:\s*(?:readonly|writable|writeable|readable|off|true|false))?`;
const BLOCK_DIRECTIVES = [
	new RegExp(
		String.raw`^eslint-(?:disable|enable|disable-line|disable-next-line)${RULES}${REASON}$`,
		'u'
	),
	new RegExp(String.raw`^eslint\s+${RULE}\s*:[\s\S]*$`, 'u'),
	new RegExp(String.raw`^(?:globals?|exported)\s+${GLOBAL}(?:\s*,\s*${GLOBAL})*$`, 'u'),
];
const LINE_DIRECTIVES = [
	new RegExp(String.raw`^eslint-disable-(?:next-)?line${RULES}${REASON}$`, 'u'),
	/^\/\s*<(?:reference|amd-module|amd-dependency)\s[^<>]*\/>$/u,
];
const DIRECTIVES = [
	/^@ts-(?:expect-error|ignore)(?:\W|$)/u,
	/^@ts-(?:no)?check$/u,
	/^prettier-ignore$/u,
	/^@vite-ignore$/u,
	/^webpack[A-Z][A-Za-z]*:\s*(?:"[^"]*"|'[^']*'|true|false|-?\d+|\[[^\]]*\])$/u,
	/^[@#]__(?:PURE|NO_SIDE_EFFECTS)__$/u,
	/^(?:v8|c8|istanbul) ignore (?:next(?: \d+)?|start|stop|if|else|file)(?: -- @preserve)?$/u,
	/^@(?:vitest|jest)-environment\s+\S+$/u,
	/^@jsx(?:ImportSource|Runtime|Frag)?\s+\S+$/u,
];
const URLS = /^https?:\/\/\S+(?:\s+https?:\/\/\S+)*$/u;
const OWN = /\bskysa\/[\w-]+/u;
const SWITCHES = /^(eslint(?:-enable|-disable(?:-next-line|-line)?)?)(?:\s|$)/u;
const TYPE_LINE =
	/^(?:@(?:type|satisfies|typedef|callback|template|param|arg|argument|returns?|property|prop|this|enum|overload|throws)(?:\s+\{.*\})?(?:\s+\[?[\w$.]+(?:=[^\]\s]*)?\]?)?|@import\s+.+\s+from\s+(["'])[^"']+\1)$/u;
const EXPORTS = new Set([
	'ExportNamedDeclaration',
	'ExportDefaultDeclaration',
	'ExportAllDeclaration',
	'TSExportAssignment',
]);
const MEMBERS = new Set([
	'TSPropertySignature',
	'TSMethodSignature',
	'TSCallSignatureDeclaration',
	'TSConstructSignatureDeclaration',
	'TSIndexSignature',
	'TSEnumMember',
	'PropertyDefinition',
	'MethodDefinition',
	'AccessorProperty',
	'TSAbstractPropertyDefinition',
	'TSAbstractMethodDefinition',
	'TSAbstractAccessorProperty',
]);
const FUNCTIONS = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);

const textOf = (comment) =>
	comment.type === 'Block'
		? comment.value
				.split('\n')
				.map((line) => line.replace(/^\s*\*+\s?/u, '').trim())
				.join('\n')
				.trim()
		: comment.value.trim();

const isJsdoc = (comment) => comment.type === 'Block' && /^\*(?!\*)/u.test(comment.value);

const namesOf = (pattern) => {
	if (pattern === null || pattern === undefined) return [];
	if (pattern.type === 'Identifier') return [pattern.name];
	if (pattern.type === 'ObjectPattern')
		return pattern.properties.flatMap((property) =>
			namesOf(property.value ?? property.argument)
		);
	if (pattern.type === 'ArrayPattern') return pattern.elements.flatMap(namesOf);
	if (pattern.type === 'AssignmentPattern') return namesOf(pattern.left);
	if (pattern.type === 'RestElement') return namesOf(pattern.argument);
	return [];
};

const declaredBy = (statement) =>
	statement.type === 'VariableDeclaration'
		? statement.declarations.flatMap(({ id }) => namesOf(id))
		: namesOf(statement.id);

const switchesOff = (text) => {
	const kind = SWITCHES.exec(text)?.[1];
	if (kind === undefined) return undefined;
	const said = text
		.replace(/\s+/gu, ' ')
		.split(/ -{2,}(?: |$)/u)[0]
		.trim();
	const ours = OWN.exec(said);
	if (ours !== null) return { messageId: 'disable', data: { rule: ours[0] } };
	return kind.startsWith('eslint-disable') &&
		said
			.slice(kind.length)
			.split(',')
			.every((name) => name.trim().replace(/^(["']?)(.*)\1$/su, '$2') === '')
		? { messageId: 'blanket' }
		: undefined;
};

const TS_SWITCH = /^@ts-(?:expect-error|ignore)(?=\W|$)/u;

const unreasoned = (text) => {
	const kind = SWITCHES.exec(text)?.[1];
	if (kind?.startsWith('eslint-disable') === true) {
		const [said, ...why] = text.replace(/\s+/gu, ' ').split(/ -{2,}(?: |$)/u);
		return said.trim() !== kind && why.join(' ').trim() === '';
	}
	const ts = TS_SWITCH.exec(text);
	return ts !== null && text.slice(ts[0].length).replace(/^[\s:-]*/u, '') === '';
};

export const noComments = {
	meta: {
		type: 'suggestion',
		docs: {
			description:
				'Comments are API documentation on an export, a directive to a tool, or a vendor documentation URL, and nothing else.',
		},
		messages: {
			comment: [
				'Comments are not written here: nothing checks one, so it goes stale, and it is where a workaround gets explained instead of fixed.',
				'Delete it, and put what it says where it is held to: what the code does, in a name; what must not happen, in a type; how it behaves, in a test; why it is so, in docs/ARCHITECTURE.md or a decision record.',
				'If it explains a workaround, fix what the workaround is for.',
				'What stays is /** JSDoc */ directly on an exported declaration or a member of an exported type, which ships as its API documentation; a directive to a tool, such as eslint-disable-next-line with its rule and reason, or @ts-expect-error with its reason; and a comment that is nothing but a vendor documentation URL.{{hint}}',
			].join(' '),
			disable: [
				"'{{rule}}' is not switched off in a comment: the rule is the architecture, and a line that opts out of it is the workaround it is there to stop.",
				'Do what its message says.',
				'If this file really is one of the controlled modules, that is a change to the allow-list in eslint.config.js, proposed and reviewed as one.{{hint}}',
			].join(' '),
			blanket:
				'An eslint-disable names the rule it switches off and gives its reason after ` -- `: one that names no rule switches off every rule, the architecture among them.{{hint}}',
			reason: [
				'A directive that switches a check off says why: an eslint-disable gives its reason after ` -- `, and @ts-expect-error or @ts-ignore after the directive.',
				'If the reason is a workaround, fix what the workaround is for instead.{{hint}}',
			].join(' '),
		},
		schema: [
			{
				type: 'object',
				properties: {
					directives: { type: 'array', items: { type: 'string' } },
					hint: { type: 'string', minLength: 1 },
				},
				additionalProperties: false,
			},
		],
	},
	create: (context) => {
		const { sourceCode } = context;
		const extra = (context.options[0]?.directives ?? []).map(
			(source) => new RegExp(source, 'u')
		);
		const given = context.options[0]?.hint;
		const hint = given === undefined ? '' : ` ${given}`;
		const typedByJsdoc = /\.[cm]?jsx?$/u.test(context.filename);

		const exported = new Set(
			sourceCode.ast.body.flatMap((statement) => {
				if (statement.type === 'ExportNamedDeclaration' && !statement.source)
					return statement.specifiers.map(({ local }) => local.name ?? local.value);
				if (
					statement.type === 'ExportDefaultDeclaration' &&
					statement.declaration.type === 'Identifier'
				)
					return [statement.declaration.name];
				return [];
			})
		);

		const underExport = (node) => {
			const { parent } = node;
			if (parent === null || parent === undefined || FUNCTIONS.has(parent.type)) return false;
			if (EXPORTS.has(parent.type)) return true;
			if (parent.type === 'Program')
				return declaredBy(node).some((name) => exported.has(name));
			return underExport(parent);
		};
		const documents = (node) =>
			EXPORTS.has(node.type) ||
			(node.parent?.type === 'Program' &&
				declaredBy(node).some((name) => exported.has(name))) ||
			(MEMBERS.has(node.type) && underExport(node));

		const startingAt = (token) => {
			const deepest = sourceCode.getNodeByRangeIndex(token.range[0]);
			const up = (node) =>
				node === null || node === undefined || node.range[0] !== token.range[0]
					? []
					: [node, ...up(node.parent)];
			return up(deepest);
		};

		const decoratedBy = (token) =>
			sourceCode.ast.body.filter((statement) =>
				[statement, statement.declaration].some((node) =>
					node?.decorators?.some(({ range }) => range[0] === token.range[0])
				)
			);

		const onExport = (comment) => {
			const next = sourceCode.getTokenAfter(comment, { includeComments: true });
			if (next === null || next.type === 'Block' || next.type === 'Line') return false;
			if (next.loc.start.line - comment.loc.end.line > 1) return false;
			return (
				startingAt(next).some(documents) ||
				(next.value === '@' && decoratedBy(next).some(documents))
			);
		};

		const isDirective = (comment, text) =>
			[
				...DIRECTIVES,
				...extra,
				...(comment.type === 'Block' ? BLOCK_DIRECTIVES : LINE_DIRECTIVES),
			].some((pattern) =>
				pattern.test(
					comment.type === 'Line' ? comment.value.trimEnd().replace(/^ /u, '') : text
				)
			);

		const allowed = (comment) => {
			if (comment.type === 'Shebang' || comment.type === 'Hashbang') return true;
			const text = textOf(comment);
			if (isDirective(comment, text)) return true;
			if (URLS.test(text)) return true;
			if (!isJsdoc(comment)) return false;
			if (
				typedByJsdoc &&
				text.split('\n').every((line) => line === '' || TYPE_LINE.test(line))
			)
				return true;
			return onExport(comment);
		};

		const lines = (comment) =>
			Array.from({ length: comment.loc.end.line - comment.loc.start.line + 1 }, (_, at) => {
				const line = comment.loc.start.line + at;
				return {
					start: { line, column: at === 0 ? comment.loc.start.column : 0 },
					end: {
						line,
						column:
							line === comment.loc.end.line
								? comment.loc.end.column
								: sourceCode.lines[line - 1].length,
					},
				};
			});

		return {
			Program: () => {
				const comments = sourceCode.getAllComments();
				comments
					.map((comment) => ({ comment, problem: switchesOff(textOf(comment)) }))
					.filter(({ problem }) => problem !== undefined)
					.forEach(({ comment, problem }) => {
						context.report({
							loc: comment.loc,
							messageId: problem.messageId,
							data: { ...problem.data, hint },
						});
					});
				comments
					.filter((comment) => {
						const text = textOf(comment);
						return (
							switchesOff(text) === undefined &&
							isDirective(comment, text) &&
							unreasoned(text)
						);
					})
					.forEach((comment) => {
						context.report({ loc: comment.loc, messageId: 'reason', data: { hint } });
					});
				comments
					.filter((comment) => !allowed(comment))
					.flatMap(lines)
					.forEach((loc) => {
						context.report({ loc, messageId: 'comment', data: { hint } });
					});
			},
		};
	},
};
