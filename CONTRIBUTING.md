# Contributing to skysa-kit

Thanks for looking.
The kit is the shared layers of the Skysa apps, so a change here reaches every one of them: the most useful contributions are bug reports against real use, and small focused pull requests.

Read [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) first.
It is the source of truth for the architecture, and with the records in [`docs/decisions/`](docs/decisions/README.md) it explains why a lot of things are the shape they are.
Open work is in the issue tracker; pick an issue or open one before starting anything larger than a fix.
If a change needs to deviate from it, say so and propose the edit to `docs/ARCHITECTURE.md` in the same pull request.
A bug you meet in an app built on the kit may be the app's: [skysa-notes](https://github.com/skysa-org/skysa-notes) has its own tracker.

## Getting it running

Node 22.13 or later and pnpm 10 (`corepack enable`).
The server's tests use `node:sqlite`, which 22.x before 22.13 keeps behind a flag or does not have.

```bash
pnpm install
pnpm verify   # format:check + lint + typecheck + build + knip + test + pack:check
```

The kit is libraries, with nothing to start on its own.
Each package's tests run without an account anywhere: the adapters against wire stubs, the engine against an in-memory store and remote, the server against a `node:sqlite` stand-in for D1 and scripted providers.
To see a change in a running app, run one built on the kit against your copy of it; skysa-notes' `CONTRIBUTING.md` says how to run it, and its `docs/self-hosting.md` has the provider registrations a real sync needs.

## Before you open a pull request

Run `pnpm verify`.
CI runs the same thing, a check that the D1 migrations match the schema, a check that a change to a package has a changeset, the tests again on Node 22.13, and `pnpm audit --prod` for information only.
A pull request that has not run `pnpm verify` will fail, and there is nothing in it that a maintainer can fix for you.

What is expected of a change:

- **Tests for new behavior.**
  Not coverage for its own sake — a test that fails if the thing you fixed comes back.
  A change to an adapter passes the contract every adapter passes (`packages/storage/tests/providers/contract.test.ts`).
- **Amend `docs/ARCHITECTURE.md`**, or the record in `docs/decisions/`, if the change alters a decision recorded there.
- **A changeset**, if the change touches anything under `packages/`: `pnpm run changeset`, or `pnpm run changeset --empty` for one that nothing outside the repository can observe.
  [`.changeset/README.md`](.changeset/README.md) says which bump.
- **Say why** for a new dependency, in the pull request description, and check the license.
  Anything a package ships must be MIT, Apache-2.0 or ISC; build- and test-time tools are held to a looser line, but say which it is.
- **A comment is a doc comment on an export, a tool's directive, or a vendor URL, and nothing else** ([record 0004](docs/decisions/0004-lint-hardening.md)).
  A doc comment says what the code promises, in one to five lines, and sits directly on an exported declaration or a member of an exported type, where it ships as the API's documentation.
  Anything else goes where it is held to: what the code does in a name, what must not happen in a type, how it behaves in a test, and history and reasoning in `docs/ARCHITECTURE.md`, a record in `docs/decisions/` or the pull request.
  A directive that switches a check off says why: an `eslint-disable` names its rules and gives its reason after ` -- `, and `@ts-expect-error` or `@ts-ignore` gives it after the directive.
  Older comments are counted in `eslint-suppressions.json`; delete one when you are changing what it describes, then run `pnpm lint:prune` and lower `CEILING` in `tests/hardening.test.ts` to the new total.
- **Docs are one sentence per line**, so a diff shows the sentence that changed.
  Comments and docs are in American English; the docs test says where a British spelling has crept in.
- **No `let`, no loops, no mutation** outside tests; the lint rules say so.
  The few loops kept (a byte scan where recursion would go too deep) sit behind an `eslint-disable-next-line` that names its rules and says why after ` -- `.
  Each workaround has one helper: a value that changes is a `cell()` from `@skysa/storage` (`packages/storage/src/cell.ts`), and a set of listeners is `createEmitter` or `createStore` (`packages/client/src/store/emitter.ts`).
- **Check the vendor docs** rather than assuming, for anything about a provider API — scopes, endpoints, conflict semantics — and put the URL in a comment that is nothing but the URL.

The hard rules in [`CLAUDE.md`](CLAUDE.md) apply to everyone, not just to the assistant: nothing in the kit names an app, document content never reaches the server, the server reads its configuration only from `createApp`, and no user data is ever lost on a sync conflict.

## Commits and pull requests

Small pull requests against `main`.
One concern each — a refactor bundled with a fix makes the fix impossible to review and impossible to revert on its own.

Write the commit message for someone reading `git log` in a year: what changed and why, not what the diff already says.

## The CLA

Every contributor signs the [Individual Contributor License Agreement](CLA-individual.md) once — once per person, not once per pull request.
A bot comments on your first pull request with a link and the sentence to post; signatures live in the `cla-signatures` branch of this repository, and hold your GitHub username, your numeric GitHub user id, the id and timestamp of the comment you signed with, and the number of the pull request it was on.
No email address, and no part of your contribution.
That branch holds nothing else and is never merged into `main`.

**It is a license grant, not an assignment.**
You keep ownership of everything you write, and you keep the right to use your own work anywhere else, under any terms you like.
What you grant is permission for the project to use, modify, sublicense and distribute your contribution — which is what lets the project ship it at all, and what lets it stay relicensable if the license ever has to change.

In exchange, the agreement binds the project in the other direction: every contribution stays available under AGPL-3.0, or a license one-way compatible with it, whatever else happens.
The sublicensing right cannot be used to take the project closed.

If you are contributing as part of your job, check whether your employer owns what you write.
If they do, they sign [`CLA-entity.md`](CLA-entity.md) instead — it is prepared but not yet in use, so mention it on the pull request and it will be sorted out there.

Both texts are **drafts that have not been reviewed by counsel**, and say so at the top.
They may change before they are enforced.

## Reporting a security problem

Do not open an issue.
See [`SECURITY.md`](SECURITY.md).

## Conduct

See [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md).
In short: be decent, assume good faith, and take it as read that the person you are replying to is trying.
