const EVENT = 'useEffectEvent';
const EFFECTS = new Set(['useEffect', 'useLayoutEffect', 'useInsertionEffect', EVENT]);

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
	'TSInstantiationExpression',
]);
const unwrap = (node) => (WRAPPERS.has(node.type) ? unwrap(node.expression) : node);

const keyOf = (property) =>
	property.type !== 'Property' || (property.computed && property.key.type === 'Identifier')
		? undefined
		: nameOf(property.key);

export const noEffects = {
	meta: {
		type: 'problem',
		docs: {
			description:
				"React's effects are called only by the framework's controlled modules, never by product code.",
		},
		messages: {
			effect: [
				"'{{name}}' is not used in product code: an effect runs after render, in an order no reviewer sees, and it is where stale closures, missed cleanups and doubled requests come from.",
				'Write what the code is doing instead.',
				'A value worked out from props or state is computed during render, with no state and no effect.',
				'Something outside React that changes is a store read through useSyncExternalStore, whose subscribe starts and stops what the store needs.',
				'Something the user did is handled in its event handler.',
				'State that starts again for another item is a `key` on the component.',
				'{{allowed}}',
			].join(' '),
			effectEvent: [
				"'{{name}}' is not used in product code: an effect event only has meaning inside an effect, so outside the controlled module it is an effect under another name, with the same unseen order and stale closures.",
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
		const sources = new Set(['react']);
		const modules = context.options[0]?.allowed ?? [];
		const hint = context.options[0]?.hint;
		const owned = modules.length > 0;
		const fallback = owned
			? `If nothing here fits, the lifecycle belongs in a narrow, named hook, with its tests, in a module that may call an effect (${modules.join(', ')}): use what it exports.`
			: hint === undefined
				? 'No module of this repository may call an effect: use a hook this repository already imports, and only if none fits, say so and propose the controlled hook, and its module for hardening.effects.allow in eslint.config.js, rather than writing an effect here.'
				: 'No module of this repository may call an effect: if nothing here fits, use a hook it imports.';
		const hinted = (text) => (hint === undefined ? text : `${text} ${hint}`);
		const LATEST =
			'A callback that must read the latest value without subscribing again is a useLatest-style hook that reads the value its component was last committed with';
		const endings = {
			effect: hinted(fallback),
			effectEvent: hinted(
				owned
					? `A callback that must read the latest value without subscribing again is what the controlled module exports for it, a useLatest-style hook that reads the value its component was last committed with. ${fallback}`
					: hint === undefined
						? `${LATEST}: use the one this repository already imports, and only if it has none, say so and propose a module that exports one, for hardening.effects.allow in eslint.config.js, rather than writing an effect event here.`
						: `${LATEST}: use the one this repository imports.`
			),
		};
		const report = (node, name) => {
			const messageId = name === EVENT ? 'effectEvent' : 'effect';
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

		const variableOf = (identifier) => {
			const within = (scope) => {
				if (scope === null) return null;
				const declared = scope.set.get(identifier.name);
				if (declared?.identifiers.includes(identifier)) return declared;
				const reference = scope.references.find((found) => found.identifier === identifier);
				return reference === undefined ? within(scope.upper) : reference.resolved;
			};
			return within(sourceCode.getScope(identifier));
		};
		const inTypeQuery = (node) =>
			node.type === 'TSQualifiedName'
				? inTypeQuery(node.parent)
				: node.type === 'TSTypeQuery';
		const counted = (variable) =>
			variable.references
				.filter(
					(reference) =>
						reference.isRead() &&
						!reference.isWrite() &&
						reference.isValueReference !== false &&
						!inTypeQuery(reference.identifier.parent)
				)
				.map((reference) => reference.identifier)
				.filter((identifier, at, all) => all.indexOf(identifier) === at);
		const passes = (node) => {
			const { parent } = node;
			if (WRAPPERS.has(parent.type)) return parent.expression === node;
			if (parent.type === 'SequenceExpression') return parent.expressions.at(-1) === node;
			if (parent.type === 'LogicalExpression') return true;
			if (parent.type === 'ConditionalExpression') return parent.test !== node;
			return false;
		};
		const bound = (node) =>
			node.parent.type === 'MemberExpression' &&
			node.parent.object === node &&
			propertyOf(node.parent) === 'bind' &&
			node.parent.parent.type === 'CallExpression' &&
			node.parent.parent.callee === node.parent;
		const outermost = (node) => {
			if (passes(node)) return outermost(node.parent);
			if (bound(node)) return outermost(node.parent.parent);
			return node;
		};
		const ASSIGNS = new Set(['=', '??=', '||=', '&&=']);
		const aliasOf = (identifier) => {
			const node = outermost(identifier);
			const { parent } = node;
			if (
				parent.type === 'VariableDeclarator' &&
				parent.init === node &&
				parent.id.type === 'Identifier'
			)
				return variableOf(parent.id);
			if (
				parent.type === 'AssignmentExpression' &&
				ASSIGNS.has(parent.operator) &&
				parent.right === node &&
				parent.left.type === 'Identifier'
			)
				return variableOf(parent.left);
			if (
				parent.type === 'AssignmentPattern' &&
				parent.right === node &&
				parent.left.type === 'Identifier'
			)
				return variableOf(parent.left);
			return null;
		};
		const sites = (variable, seen) =>
			counted(variable).flatMap((identifier) => {
				const alias = aliasOf(identifier);
				if (alias === null || seen.has(alias)) return [identifier];
				const further = sites(alias, new Set([...seen, alias]));
				return further.length === 0 ? [identifier] : further;
			});
		const said = new Set();
		const spend = (variable, fallback, name) => {
			const found =
				variable === null || variable === undefined
					? []
					: sites(variable, new Set([variable]));
			if (found.length === 0) {
				report(fallback, name);
				return;
			}
			found.forEach((identifier) => {
				if (said.has(identifier)) return;
				said.add(identifier);
				report(identifier, name);
			});
		};

		const fromReact = (source) => source?.type === 'Literal' && sources.has(source.value);
		const isReact = (wrapped, seen = new Set()) => {
			const node = unwrap(wrapped);
			if (node.type === 'AwaitExpression')
				return node.argument.type === 'ImportExpression' && fromReact(node.argument.source);
			if (node.type !== 'Identifier') return false;
			const reference = resolved(node);
			if (reference === undefined) return false;
			const variable = reference.resolved;
			if (variable === null || variable.defs.length === 0) return node.name === 'React';
			if (
				variable.defs.some(
					(def) =>
						def.type === 'ImportBinding' &&
						fromReact(def.parent.source) &&
						(def.node.type !== 'ImportSpecifier' ||
							nameOf(def.node.imported) === 'default')
				)
			)
				return true;
			const [def] = variable.defs;
			if (
				variable.defs.length !== 1 ||
				def.type !== 'Variable' ||
				def.parent.kind !== 'const'
			)
				return false;
			const init = def.node.id.type === 'Identifier' ? def.node.init : null;
			return init !== null && !seen.has(init) && isReact(init, new Set([...seen, init]));
		};
		const destructured = (pattern, init) => {
			if (pattern?.type !== 'ObjectPattern' || init === null || init === undefined) return;
			if (!isReact(init)) return;
			pattern.properties
				.filter((property) => EFFECTS.has(keyOf(property)))
				.forEach((property) => {
					const target =
						property.value.type === 'AssignmentPattern'
							? property.value.left
							: property.value;
					if (target.type === 'Identifier')
						spend(variableOf(target), property, keyOf(property));
					else report(property, keyOf(property));
				});
		};

		return {
			ImportDeclaration: (node) => {
				if (!sources.has(node.source.value) || node.importKind === 'type') return;
				node.specifiers
					.filter(
						(specifier) =>
							specifier.type === 'ImportSpecifier' &&
							specifier.importKind !== 'type' &&
							EFFECTS.has(nameOf(specifier.imported))
					)
					.forEach((specifier) => {
						spend(
							sourceCode.getDeclaredVariables(specifier)[0],
							specifier,
							nameOf(specifier.imported)
						);
					});
			},
			ExportNamedDeclaration: (node) => {
				if (node.source === null || node.source === undefined) return;
				if (!sources.has(node.source.value) || node.exportKind === 'type') return;
				node.specifiers
					.filter(
						(specifier) =>
							specifier.exportKind !== 'type' && EFFECTS.has(nameOf(specifier.local))
					)
					.forEach((specifier) => {
						report(specifier, nameOf(specifier.local));
					});
			},
			ExportAllDeclaration: (node) => {
				if (sources.has(node.source.value) && node.exportKind !== 'type')
					report(node, 'useEffect');
			},
			MemberExpression: (node) => {
				const name = propertyOf(node);
				if (name !== undefined && EFFECTS.has(name) && isReact(node.object)) {
					const alias = aliasOf(node);
					if (alias === null) report(node, name);
					else spend(alias, node, name);
				}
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
