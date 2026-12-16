const TIMERS = new Set([
	'setTimeout',
	'setInterval',
	'setImmediate',
	'requestAnimationFrame',
	'requestIdleCallback',
	'queueMicrotask',
]);
const GLOBAL_OBJECTS = new Set(['globalThis', 'window', 'self', 'global']);
const TIMER_MODULES = new Set(['timers', 'node:timers', 'timers/promises', 'node:timers/promises']);

const nameOf = (node) => {
	if (node.type === 'Identifier') return node.name;
	if (node.type === 'Literal' && typeof node.value === 'string') return node.value;
	if (node.type === 'TemplateLiteral' && node.expressions.length === 0)
		return node.quasis[0].value.cooked;
	return undefined;
};

const propertyOf = (node) =>
	node.computed && node.property.type === 'Identifier' ? undefined : nameOf(node.property);

const WRAPPERS = new Set([
	'ChainExpression',
	'TSNonNullExpression',
	'TSAsExpression',
	'TSSatisfiesExpression',
	'TSTypeAssertion',
]);
const unwrap = (node) => (WRAPPERS.has(node.type) ? unwrap(node.expression) : node);

const keyOf = (property) =>
	property.type !== 'Property' || (property.computed && property.key.type === 'Identifier')
		? undefined
		: nameOf(property.key);

const inTypeQuery = (node) =>
	node.parent.type === 'TSTypeQuery' ||
	(node.parent.type === 'TSQualifiedName' && inTypeQuery(node.parent));

export const noTimers = {
	meta: {
		type: 'problem',
		docs: {
			description:
				"The platform's timers are called only by the controlled timer module, never by product code.",
		},
		messages: {
			timer: [
				"'{{name}}' is not called in product code.",
				'A timer or a deferral that waits for something to be ready patches a race and leaves it there: await the promise, the event or the store change that says it is ready, and put right the order things happen in.',
				'UI state is not held by a timer: derive it during render from state and props.',
				"A request's deadline is AbortSignal.timeout(ms).",
				'Where time itself is the feature (a debounce, a retry, an expiry), the code takes its clock as a port it is handed, a `setTimer(callback, ms)` that returns its cancel, so a test can drive it.',
				'{{allowed}}',
			].join(' '),
		},
		schema: [
			{
				type: 'object',
				properties: { allowed: { type: 'array', items: { type: 'string' } } },
				additionalProperties: false,
			},
		],
	},
	create: (context) => {
		const { sourceCode } = context;
		const modules = context.options[0]?.allowed ?? [];
		const allowed =
			modules.length === 0
				? 'No module of this repository may call a timer: if time is the feature, say so and propose the controlled timer module for hardening.timers.allow in eslint.config.js, rather than calling one here.'
				: `Only the controlled timer module calls the platform's timers (${modules.join(', ')}): build the port on what it exports.`;
		const report = (node, name) => {
			context.report({ node, messageId: 'timer', data: { name, allowed } });
		};

		const resolved = (node) =>
			sourceCode.getScope(node).references.find(({ identifier }) => identifier === node)
				?.resolved;
		const isGlobal = (node) => {
			const variable = resolved(node);
			return variable === null || variable === undefined || variable.defs.length === 0;
		};
		const aliasOf = (node) => {
			const defs = resolved(node)?.defs ?? [];
			if (defs.length !== 1) return undefined;
			const [def] = defs;
			if (def.type !== 'Variable' || def.parent.kind !== 'const') return undefined;
			return def.node.id.type === 'Identifier' ? (def.node.init ?? undefined) : undefined;
		};
		const isGlobalObject = (wrapped, seen = new Set()) => {
			const node = unwrap(wrapped);
			if (node.type === 'Identifier') {
				if (GLOBAL_OBJECTS.has(node.name) && isGlobal(node)) return true;
				const init = aliasOf(node);
				return (
					init !== undefined &&
					!seen.has(init) &&
					isGlobalObject(init, new Set([...seen, init]))
				);
			}
			if (node.type !== 'MemberExpression') return false;
			const name = propertyOf(node);
			return (
				name !== undefined && GLOBAL_OBJECTS.has(name) && isGlobalObject(node.object, seen)
			);
		};
		const destructured = (pattern, init) => {
			if (pattern?.type !== 'ObjectPattern' || init === null || init === undefined) return;
			if (!isGlobalObject(init)) return;
			pattern.properties
				.filter((property) => TIMERS.has(keyOf(property)))
				.forEach((property) => {
					report(property, keyOf(property));
				});
		};
		const fromTimers = (source) =>
			source?.type === 'Literal' && TIMER_MODULES.has(source.value);

		return {
			'Program:exit': (program) => {
				const scope = sourceCode.getScope(program);
				[
					...scope.variables
						.filter((variable) => variable.defs.length === 0)
						.flatMap((variable) => variable.references),
					...scope.through,
				]
					.map(({ identifier }) => identifier)
					.filter((identifier) => TIMERS.has(identifier.name) && !inTypeQuery(identifier))
					.forEach((identifier) => {
						report(identifier, identifier.name);
					});
			},
			MemberExpression: (node) => {
				const name = propertyOf(node);
				if (name !== undefined && TIMERS.has(name) && isGlobalObject(node.object))
					report(node, name);
			},
			ImportDeclaration: (node) => {
				if (!fromTimers(node.source) || node.importKind === 'type') return;
				const values = node.specifiers.filter(
					(specifier) =>
						specifier.type !== 'ImportSpecifier' || specifier.importKind !== 'type'
				);
				if (node.specifiers.length === 0 || values.length > 0)
					report(node, node.source.value);
			},
			ExportNamedDeclaration: (node) => {
				if (fromTimers(node.source) && node.exportKind !== 'type')
					report(node, node.source.value);
			},
			ExportAllDeclaration: (node) => {
				if (fromTimers(node.source) && node.exportKind !== 'type')
					report(node, node.source.value);
			},
			ImportExpression: (node) => {
				if (fromTimers(node.source)) report(node, node.source.value);
			},
			CallExpression: (node) => {
				if (
					node.callee.type === 'Identifier' &&
					node.callee.name === 'require' &&
					isGlobal(node.callee) &&
					fromTimers(node.arguments[0])
				)
					report(node, node.arguments[0].value);
			},
			VariableDeclarator: (node) => {
				destructured(node.id, node.init);
			},
			AssignmentExpression: (node) => {
				destructured(node.left, node.right);
			},
			AssignmentPattern: (node) => {
				destructured(node.left, node.right);
			},
		};
	},
};
