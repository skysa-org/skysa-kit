const TIMERS = new Set([
	'setTimeout',
	'setInterval',
	'setImmediate',
	'requestAnimationFrame',
	'requestIdleCallback',
	'queueMicrotask',
	'MessageChannel',
]);
const SCHEDULER = new Set(['scheduler']);
const SCHEDULED = new Set(['postTask', 'yield']);
const PROMISE = new Set(['Promise']);
const REFLECT = new Set(['Reflect']);
const SYMBOL = new Set(['Symbol']);
const SETTLED = new Set(['then', 'catch', 'finally']);
const GLOBAL_OBJECTS = new Set(['globalThis', 'window', 'self', 'global']);
const TIMER_MODULES = new Set(['timers', 'node:timers', 'timers/promises', 'node:timers/promises']);

const nameOf = (node) => {
	if (node.type === 'Identifier') return node.name;
	if (node.type === 'Literal' && typeof node.value === 'string') return node.value;
	if (node.type === 'TemplateLiteral' && node.expressions.length === 0)
		return node.quasis[0].value.cooked;
	return undefined;
};

const literalKey = (node) =>
	(node.type === 'Literal' && typeof node.value === 'string') ||
	(node.type === 'TemplateLiteral' && node.expressions.length === 0)
		? nameOf(node)
		: undefined;

const WRAPPERS = new Set([
	'ChainExpression',
	'TSNonNullExpression',
	'TSAsExpression',
	'TSSatisfiesExpression',
	'TSTypeAssertion',
]);
const unwrap = (node) => (WRAPPERS.has(node.type) ? unwrap(node.expression) : node);

const named = (key, computed) => {
	if (!computed) return nameOf(key);
	const bare = unwrap(key);
	return bare.type === 'Identifier' ? undefined : nameOf(bare);
};

const propertyOf = (node) => named(node.property, node.computed);

const keyOf = (property) =>
	property.type === 'Property' ? named(property.key, property.computed) : undefined;

const WELL_KNOWN_SYMBOLS = new Set([
	'asyncDispose',
	'asyncIterator',
	'dispose',
	'hasInstance',
	'isConcatSpreadable',
	'iterator',
	'match',
	'matchAll',
	'replace',
	'search',
	'species',
	'split',
	'toPrimitive',
	'toStringTag',
	'unscopables',
]);

const isNumber = (node) =>
	(node.type === 'Literal' && typeof node.value === 'number') ||
	(node.type === 'UnaryExpression' &&
		(node.operator === '-' || node.operator === '+') &&
		node.argument.type === 'Literal' &&
		typeof node.argument.value === 'number');

const DESTRUCTURING = new Set(['ArrayPattern', 'RestElement']);

const unwrapDefault = (node) => (node.type === 'AssignmentPattern' ? node.left : node);

const inTypeReference = (node) =>
	node.parent.type === 'TSTypeReference' ||
	node.parent.type === 'TSClassImplements' ||
	node.parent.type === 'TSInterfaceHeritage' ||
	(node.parent.type === 'TSQualifiedName' && inTypeReference(node.parent));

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
			dynamic: [
				"'{{name}}' reads a global object by a key worked out at run time, which cannot be shown not to be a timer, so it is not written in product code.",
				'Name the property where it is read, so the lint can judge it.',
				'If it is a timer or a deferral, one that waits for something to be ready patches a race and leaves it there: await the promise, the event or the store change that says it is ready.',
				'{{allowed}}',
			].join(' '),
			deferral: [
				"'{{name}}' is a deferral, and is not called in product code: it runs the rest later, which patches a race the way a timer does and leaves it there.",
				'Await the promise, the event or the store change that says the thing is ready, and put right the order things happen in.',
				'{{allowed}}',
			].join(' '),
		},
		schema: [
			{
				type: 'object',
				properties: {
					allowed: { type: 'array', items: { type: 'string' } },
					hint: { type: 'string', minLength: 1 },
				},
				additionalProperties: false,
			},
		],
	},
	create: (context) => {
		const { sourceCode } = context;
		const modules = context.options[0]?.allowed ?? [];
		const hint = context.options[0]?.hint;
		const owned = modules.length > 0;
		const fallback = owned
			? `Only the controlled timer module calls the platform's timers (${modules.join(', ')}): build the port on what it exports.`
			: hint === undefined
				? 'No module of this repository may call a timer: if time is the feature, build the port on the clock this repository already imports, and only if it has none, say so and propose the controlled timer module for hardening.timers.allow in eslint.config.js, rather than calling one here.'
				: 'No module of this repository may call a timer: if time is the feature, build the port on the clock it imports.';
		const hinted = (text) => (hint === undefined ? text : `${text} ${hint}`);
		const endings = {
			timer: hinted(fallback),
			dynamic: hinted(fallback),
			deferral: hinted(
				owned
					? `Code that must run once what is running now has finished calls the controlled timer module's afterThis(callback), the one sanctioned deferral. ${fallback}`
					: hint === undefined
						? 'Code that must run once what is running now has finished calls the afterThis(callback) of the clock this repository already imports, the one sanctioned deferral; only if it has none, say so and propose a controlled timer module that exports one, for hardening.timers.allow in eslint.config.js, rather than deferring here.'
						: 'Code that must run once what is running now has finished calls the afterThis(callback) of the clock this repository imports, the one sanctioned deferral.'
			),
		};
		const report = (
			node,
			name,
			messageId = name === 'MessageChannel' ? 'deferral' : 'timer'
		) => {
			context.report({ node, messageId, data: { name, allowed: endings[messageId] } });
		};

		const resolved = (node) => {
			const found = (scope) =>
				scope === null
					? undefined
					: (scope.references.find(({ identifier }) => identifier === node) ??
						found(scope.upper));
			return found(sourceCode.getScope(node));
		};
		const isGlobal = (node) => {
			const reference = resolved(node);
			return (
				reference !== undefined &&
				(reference.resolved === null || reference.resolved.defs.length === 0)
			);
		};
		const soleConst = (node) => {
			const defs = resolved(node)?.resolved?.defs ?? [];
			if (defs.length !== 1) return undefined;
			const [def] = defs;
			return def.type === 'Variable' && def.parent.kind === 'const' ? def : undefined;
		};
		const aliasOf = (node) => {
			const def = soleConst(node);
			return def?.node.id.type === 'Identifier' ? (def.node.init ?? undefined) : undefined;
		};
		const fromGlobalObject = (names, node, seen) => {
			const def = soleConst(node);
			if (def?.node.id.type !== 'ObjectPattern' || def.node.init === null) return false;
			const property = def.node.id.properties.find(
				(candidate) =>
					candidate.type === 'Property' && unwrapDefault(candidate.value) === def.name
			);
			return (
				property !== undefined &&
				names.has(keyOf(property)) &&
				!seen.has(def.node.init) &&
				isGlobalNamed(GLOBAL_OBJECTS, def.node.init, new Set([...seen, def.node.init]))
			);
		};
		const isGlobalNamed = (names, wrapped, seen = new Set()) => {
			const node = unwrap(wrapped);
			if (node.type === 'Identifier') {
				if (names.has(node.name) && isGlobal(node)) return true;
				if (fromGlobalObject(names, node, seen)) return true;
				const init = aliasOf(node);
				return (
					init !== undefined &&
					!seen.has(init) &&
					isGlobalNamed(names, init, new Set([...seen, init]))
				);
			}
			if (node.type === 'CallExpression') {
				const [target, key, ...rest] = reflectArguments(node) ?? [];
				const name =
					key === undefined || target.type === 'SpreadElement' || rest.length > 0
						? undefined
						: literalKey(unwrap(key));
				return (
					name !== undefined &&
					names.has(name) &&
					isGlobalNamed(GLOBAL_OBJECTS, target, seen)
				);
			}
			if (node.type !== 'MemberExpression') return false;
			const name = propertyOf(node);
			return (
				name !== undefined &&
				names.has(name) &&
				isGlobalNamed(GLOBAL_OBJECTS, node.object, seen)
			);
		};
		const isGlobalObject = (node) => isGlobalNamed(GLOBAL_OBJECTS, node);
		const isSymbol = (wrapped) => {
			const node = unwrap(wrapped);
			if (node.type === 'MemberExpression')
				return (
					!node.computed &&
					WELL_KNOWN_SYMBOLS.has(propertyOf(node)) &&
					isGlobalNamed(SYMBOL, node.object)
				);
			if (node.type !== 'CallExpression') return false;
			const callee = unwrap(node.callee);
			return (
				isGlobalNamed(SYMBOL, callee) ||
				(callee.type === 'MemberExpression' &&
					propertyOf(callee) === 'for' &&
					isGlobalNamed(SYMBOL, callee.object))
			);
		};
		const isDynamicKey = (wrapped) => {
			const node = unwrap(wrapped);
			return (
				node.type !== 'PrivateIdentifier' &&
				!isNumber(node) &&
				literalKey(node) === undefined &&
				!isSymbol(node)
			);
		};
		const reportDynamic = (node) => {
			context.report({
				node,
				messageId: 'dynamic',
				data: { name: sourceCode.getText(node), allowed: endings.dynamic },
			});
		};
		const isWrittenTo = (node) => {
			const { parent: up } = node;
			return (
				(up.type === 'AssignmentExpression' && up.left === node && up.operator === '=') ||
				(up.type === 'UnaryExpression' && up.operator === 'delete') ||
				DESTRUCTURING.has(up.type) ||
				(up.type === 'AssignmentPattern' && up.left === node) ||
				(up.type === 'Property' &&
					up.value === node &&
					up.parent.type === 'ObjectPattern') ||
				((up.type === 'ForOfStatement' || up.type === 'ForInStatement') && up.left === node)
			);
		};
		const isReflectGet = (wrapped) => {
			const node = unwrap(wrapped);
			return (
				node.type === 'MemberExpression' &&
				propertyOf(node) === 'get' &&
				isGlobalNamed(REFLECT, node.object)
			);
		};
		const reflectArguments = (node) => {
			const callee = unwrap(node.callee);
			if (isReflectGet(callee)) return node.arguments;
			return callee.type === 'MemberExpression' &&
				propertyOf(callee) === 'call' &&
				isReflectGet(callee.object)
				? node.arguments.slice(1)
				: undefined;
		};
		const reflected = (node) => {
			const args = reflectArguments(node);
			if (args === undefined) return;
			const [target, key] = args;
			if (target === undefined) return;
			if (target.type === 'SpreadElement' || key?.type === 'SpreadElement') {
				if (target.type === 'SpreadElement' || isGlobalObject(target)) reportDynamic(node);
				return;
			}
			if (key === undefined) return;
			const [names, messageId] = isGlobalObject(target)
				? [TIMERS, undefined]
				: isGlobalNamed(SCHEDULER, target)
					? [SCHEDULED, 'deferral']
					: [undefined, undefined];
			if (names === undefined) return;
			const name = literalKey(unwrap(key));
			if (name === undefined) {
				if (isDynamicKey(key)) reportDynamic(node);
				return;
			}
			if (names.has(name))
				report(node, messageId === undefined ? name : `scheduler.${name}`, messageId);
		};
		const isResolved = (wrapped) => {
			const node = unwrap(wrapped);
			if (node.type !== 'CallExpression') return false;
			const callee = unwrap(node.callee);
			return (
				callee.type === 'MemberExpression' &&
				propertyOf(callee) === 'resolve' &&
				isGlobalNamed(PROMISE, callee.object)
			);
		};
		const destructured = (pattern, init) => {
			if (pattern?.type !== 'ObjectPattern' || init === null || init === undefined) return;
			if (isGlobalObject(init))
				pattern.properties
					.filter(
						(property) =>
							property.type === 'Property' &&
							property.computed &&
							isDynamicKey(property.key)
					)
					.forEach(reportDynamic);
			const [names, messageId] = isGlobalObject(init)
				? [TIMERS, undefined]
				: [isGlobalNamed(SCHEDULER, init) ? SCHEDULED : new Set(), 'deferral'];
			pattern.properties
				.filter((property) => names.has(keyOf(property)))
				.forEach((property) => {
					report(property, keyOf(property), messageId);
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
					.filter(
						(identifier) =>
							TIMERS.has(identifier.name) &&
							!inTypeQuery(identifier) &&
							!inTypeReference(identifier)
					)
					.forEach((identifier) => {
						report(identifier, identifier.name);
					});
			},
			MemberExpression: (node) => {
				const name = propertyOf(node);
				if (
					name === undefined &&
					node.computed &&
					isDynamicKey(node.property) &&
					!isWrittenTo(node) &&
					(isGlobalObject(node.object) || isGlobalNamed(SCHEDULER, node.object))
				)
					reportDynamic(node);
				if (name === undefined) return;
				if (TIMERS.has(name) && isGlobalObject(node.object)) report(node, name);
				if (SCHEDULED.has(name) && isGlobalNamed(SCHEDULER, node.object))
					report(node, `scheduler.${name}`, 'deferral');
				if (SETTLED.has(name) && isResolved(node.object))
					report(node, `Promise.resolve().${name}`, 'deferral');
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
				reflected(node);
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
