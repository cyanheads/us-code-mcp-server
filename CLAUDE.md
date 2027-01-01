# Developer Protocol

**Server:** us-code-mcp-server
**Version:** 0.2.1
**Framework:** [@cyanheads/mcp-ts-core](https://www.npmjs.com/package/@cyanheads/mcp-ts-core) `^0.13.29`
**Engines:** Bun ≥1.5.0, Node ≥24.0.0
**MCP SDK:** `@modelcontextprotocol/server` ^2.6.0
**Zod:** ^4.6.7

> **Read the framework docs first:** `node_modules/@cyanheads/mcp-ts-core/CLAUDE.md` contains the full API reference — builders, Context, error codes, exports, patterns. This file covers server-specific conventions only.

---

## The Server

Four read-only tools over the United States Code: `uscode_get_section`, `uscode_search_sections`, `uscode_browse_titles`, `uscode_find_references`. One published skill resource, no prompts, auth scopes, or API key. `IndexManager` downloads one OLRC release point and builds a local SQLite index in a worker thread; tools read the index and locally cached OLRC classification and popular name tables. `docs/design.md` records the behavior and the decisions behind it; `skills/us-code-guide/SKILL.md` is what installing agents read. Update both when a tool's behavior changes.

---

## Core Rules

- **Logic throws, framework catches.** Tool handlers have no `try/catch`. Refusals use the tool's `errors[]` contract (`ctx.fail`) or a factory with `data: { reason }`.
- **Use `ctx.log`** for request-scoped logging. No `console` calls.
- **Secrets in env vars only** — never hardcoded.
- **Both surfaces carry the same data.** `format()` renders every output field; source text goes in `fenced()`, keys in `code()`, headings through `escapeMarkdownInline()`.
- **Nothing is cut to fit a size.** A long provision returns an outline, and a list that continues returns `nextOffset`.
- **Never fill in what OLRC does not print.** An absent field stays absent; no scores or invented rankings.
- **Cut noise.** Add only what earns its place: no speculative generality, no guards for states the framework already prevents, no abstraction until a third caller proves it, no option nothing sets.
- **Close the loop on issues.** When implementing work tracked by a GitHub issue, comment on the issue with what landed and close it. Do both — a comment without a close leaves stale issues open; a close without a comment leaves no record of what shipped. The comment is for future readers — state the concrete changes, not the conversation that produced them.

---

## Patterns

### Tool

One file per tool in `src/mcp-server/tools/definitions/`; what tools share is in `tools/shared/`. The shape, cut from `browse-titles.tool.ts`:

```ts
export const browseTitlesTool = tool('uscode_browse_titles', {
  title: 'uscode_browse_titles',
  description: 'List the titles and appendices of the United States Code, or the next level down inside one: …',
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  input: z.object({
    unit: z.string().optional().describe('Unit to look into: …'),
    limit: limitField(DEFAULT_ROWS, MAX_ROWS),
    offset: offsetField(),
  }),
  output: z.object({ release: ReleaseSchema, /* … */ nextOffset: nextOffsetField() }),
  enrichment: {
    totalCount: z.number().int().describe('Units at this level, on all pages.'),
    notice: z.string().optional().describe('What the list leaves out, or what to call next.'),
  },
  errors: [
    {
      reason: 'unit_not_found',
      code: JsonRpcErrorCode.NotFound,
      when: 'unit names nothing in the Code',
      recovery: 'Name the title with a chapter ("42 U.S.C. ch. 21"), or call uscode_browse_titles with no unit to list titles and their keys.',
    },
    /* limit_too_large, index_building, index_unavailable: thrownBy 'service' */
  ],
  async handler({ limit, offset, unit }, ctx) {
    const page = { cap: MAX_ROWS, limit, offset };
    const rows = clampLimit(page, 'uscode_browse_titles', ctx);
    const index = await getIndexManager().acquire(ctx.signal);
    // Reads after this are synchronous, so one answer comes from one release point.
    /* … */
  },
  format: ({ children, release }) => [/* every field, then formatRelease(release) */],
});
```

Every tool's output starts with `release`, calls `acquire()` once, adds `staleNotices()`, composes its notices into one `ctx.enrich.notice()` call, and pages with `clampLimit` / `endPage`.

### Service

`src/index.ts` starts the index in `setup()` and stops it in `teardown()`; handlers reach it through the accessor:

```ts
setup(core) {
  const { indexDir, refreshHours } = getServerConfig();
  initIndexManager({ directory: indexDir, refreshHours, version: core.config.mcpServerVersion }).start();
},
async teardown() {
  await getIndexManager().stop();
},
```

`start()` returns at once and never rejects. The build runs in `index-build.worker.js`, which imports by relative path only.

### Server config

`src/config/server-config.ts` parses `USCODE_INDEX_DIR`, `USCODE_REFRESH_HOURS`, and `USCODE_CLAMP_LIMITS` lazily with `parseEnvConfig`, so an invalid value is reported by variable name. A blank value is unset:

```ts
refreshHours: z
  .preprocess((value) => present(value) ?? 24, z.coerce.number().int().min(0).max(HOURS_PER_YEAR))
  .describe(
    'Whole hours between checks for a new release point. 0 builds a missing or damaged index and never checks again.',
  ),
clampLimits: z
  .preprocess((value) => present(value) ?? 'true', z.stringbool())
  .describe('Whether a limit above the cap is reduced to it. When false it is rejected.'),
```

---

## Context

What the handlers here use:

| Property | Description |
|:---------|:------------|
| `ctx.log` | Request-scoped logger. Also sent to the client as `notifications/message`, so treat it as client-visible. |
| `ctx.enrich` | Notices, `totalCount`, the effective query. Reaches both surfaces, and lands only when the tool declares an `enrichment` block. |
| `ctx.fail` | Throws an entry of the tool's `errors[]` contract. |
| `ctx.signal` | Passed to `acquire()`, so a cancelled call stops waiting for the index. |

`ctx.state` and `ctx.requestInput` are unused: the server keeps nothing for a caller and never asks for input.

---

## Errors

Handlers throw — the framework catches, classifies, and formats. Declare `errors[]` inline on each tool; `recovery` is what the caller does next, and `data.reason` is what it branches on.

```ts
const index = await getIndexManager().acquire(ctx.signal);
const target = readTarget(input, index);
if (target.kind === 'refused') {
  if (target.reason === 'target_unparsed') throw ctx.fail('target_unparsed', target.message);
  /* … */
}
```

Errors thrown by shared modules and services (`limit_too_large`, `within_not_found`, `invalid_query`, `index_building`, `index_unavailable`) carry `data: { reason }` and are declared on each tool that can raise them with `thrownBy: 'service'`. A citation that does not resolve is a per-item `outcome` in `uscode_get_section`, not an error. No message names a filesystem path.

---

## Structure

```text
src/
  index.ts                       # createApp(): tools, instructions, index start and stop
  config/server-config.ts        # USCODE_* variables
  mcp-server/tools/
    definitions/*.tool.ts        # The four tools
    shared/                      # limits, release block, scope inputs, unit rows, note topics, laws by name
  services/us-code/
    index-manager.ts             # Lifecycle and acquire()
    index-update.ts              # Page, download, build, checks, publication
    olrc-tables.ts               # Classification and popular name tables cached beside the index
    index-builder.ts             # Zip to SQLite; schema.ts holds the DDL and SCHEMA_VERSION
    us-code-index.ts             # Units, texts, notes; .search and .references hold the rest
    change-notes.ts              # Which notes record adjusted amounts or an end
    code-search.ts               # Full-text search; code-references.ts lists citations
    provision-headings.ts        # Headings that put a hit first
    index-reader.ts              # Every SQL statement on an open index runs here
    index-fault.ts               # What a failed read says: a damaged file is built again
    query-syntax.ts              # Query to terms and groups; search-query.ts, name-query.ts
    word-weight.ts               # Rarity of words, for snippets
    named-laws.ts                # Laws looked up by name
    citation/                    # Parsing, resolving, formatting citations
    uslm/                        # Reading OLRC's XML into units, text, notes, references
tests/
  config/ services/ tools/       # Unit project
  fuzz/ smoke/ integration/      # One project each
  helpers/                       # Index builds, tool calls, server processes
  fixtures/                      # uslm/, olrc/, citation/
skills/us-code-guide/            # Published skill
docs/design.md                   # Behavior and decisions; docs/tree.md is generated
```

A change to the schema bumps `SCHEMA_VERSION`: the index is rebuilt, never migrated.

---

## Tests

| Command | Runs |
|:--------|:-----|
| `bun run test` | Vitest on Bun |
| `node node_modules/vitest/vitest.mjs run` | The same suite on Node |
| `bun run test --project unit` | One project: `unit`, `smoke`, `integration`, `fuzz` |

Run both runtimes for anything that touches SQLite, files, workers, or processes. `integration` runs the built `dist/`, so `bun run rebuild` first. No test reaches the network.

`tests/fixtures/olrc/**` and `tests/fixtures/uslm/**` are marked `-text` and must stay byte for byte: never reformat them or change their line endings. `olrc/` holds OLRC's download page as published, plus two edited copies for the failure cases; `uslm/` holds cuts of the published XML. Expected values are literals read from those files.

A tool test serves a real index of the fixtures and calls through `tests/helpers/tool-calls.ts`, which also checks that `content[]` holds every value of `structuredContent`:

```ts
serveIndex(() => packFixtures());

it('has every title', async () => {
  const { data } = await call(browseTitlesTool, {});
  expect(data.children[0]?.citation).toBe('Title 1');
});

it('refuses a unit that is not there', async () => {
  const { data } = await fail(browseTitlesTool, { unit: 'Title 99' });
  expect(data.reason).toBe('unit_not_found');
});
```

---

## Naming

| What | Convention | Example |
|:-----|:-----------|:--------|
| Files | kebab-case with suffix | `search-sections.tool.ts` |
| Tool names | `uscode_` + verb and noun, snake_case | `uscode_search_sections` |
| Directories | kebab-case | `src/services/us-code/` |
| Descriptions | Single string or template literal, no `+` concatenation | `'Find where the Code cites a section.'` |

---

## Skills

Two skill trees live at the project root, written for different readers:

| Tree | For | Written by |
|:-----|:----|:-----------|
| `framework-skills/` | The agent developing this server — framework skills (`metadata.audience: external`) plus any development-time skills of the server's own | `init` and the `maintenance` sync (framework skills); you (your own) |
| `skills/` | The agents that install the server and call its tools — tool chains, identifier sources, gates. This server publishes `us-code-guide` | You, deliberately, with the `add-skill` skill |

Development skills are modular instructions. Read them directly when a task matches — e.g., `framework-skills/add-tool/SKILL.md` when adding a tool. `bun run list-skills` prints the full registry. Their directory is deliberately not `skills/`: Claude Code and Codex auto-load a plugin's root `skills/`, so a server that ships `.claude-plugin/` or `.codex-plugin/` would hand them to every agent that installs it.

A published skill in root `skills/` reaches plugin installs and the `.mcpb` bundle as-is, ships in the npm package and the Docker image, and reaches MCP clients when the server opts in with `createApp({ skills: 'skills' })`. `lint:packaging` validates the tree.

**Agent skill directory:** Copy `framework-skills/` into the directory your agent discovers (Claude Code: `.claude/skills/`, others: equivalent). Skills then load as context without referencing `framework-skills/` paths. After framework updates, run the `maintenance` skill — Phase B re-syncs the agent directory.

Available skills:

| Skill | Purpose |
|:------|:--------|
| `setup` | Post-init project orientation |
| `design-mcp-server` | Design tool surface, resources, and services for a new server |
| `add-tool` | Scaffold a new tool definition |
| `add-app-tool` | Scaffold an MCP App tool + paired UI resource |
| `add-resource` | Scaffold a new resource definition |
| `add-prompt` | Scaffold a new prompt definition |
| `add-skill` | Author a skill the server publishes in root `skills/` for the agents that use it — when one earns its place, structure, validation, delivery |
| `add-service` | Scaffold a new service integration |
| `add-test` | Scaffold test file for a tool, resource, or service |
| `field-test` | Exercise tools/resources/prompts with real inputs, verify behavior, report issues |
| `tool-defs-analysis` | Read-only audit of MCP definition language across the surface — voice, leaks, defaults, recovery hints, output descriptions |
| `security-pass` | Audit server for MCP-flavored security gaps: output injection, scope blast radius, input sinks, tenant isolation |
| `code-simplifier` | Post-session cleanup against `git diff` — modernize syntax, consolidate duplication, align with the codebase |
| `polish-docs-meta` | Finalize docs, README, metadata, and agent protocol for shipping |
| `git-wrapup` | Land working-tree changes as a commit stack — version bump, changelog, verify, commit by concern, release commit on top. No tag, no push to main; opens the release PR when the project declares release PR mode |
| `release-pr-review` | Review pass on an open release PR — simplifier + correctness review, fixes as ordinary commits on top of the stack, PR body kept in sync. Release PR mode only |
| `release-and-publish` | Fast-forward merge (release PR mode) + tag + push + npm + MCP Registry + GH Release + Docker. Picks up from `git-wrapup` |
| `maintenance` | Investigate changelogs, adopt upstream changes, sync skills to agent dirs |
| `orchestrations` | Chain task skills into a gated multi-phase pipeline — build-out, QA-fix, update-ship — when you can spawn sub-agents |
| `report-issue-framework` | File a bug or feature request against `@cyanheads/mcp-ts-core` via `gh` CLI |
| `report-issue-local` | File a bug or feature request against this server's own repo via `gh` CLI |
| `techniques` | Catalog of response/data-shaping techniques — overflow handling, payload shaping, retrieval patterns |
| `api-auth` | Auth modes, scopes, JWT/OAuth |
| `api-canvas` | DataCanvas: register tabular data, run SQL, export, plus the `spillover()` helper for big result sets — Tier 3 opt-in |
| `api-config` | AppConfig, parseConfig, env vars |
| `api-context` | Context interface, RequestContext, logger, state, multi-round-trip input |
| `api-errors` | McpError, JsonRpcErrorCode, error patterns |
| `api-linter` | Definition linter rule catalog — invoked by `bun run lint:mcp` and `devcheck` |
| `api-mirror` | MirrorService: persistent self-refreshing local mirror (embedded SQLite + FTS5) of a bulk upstream dataset — Tier 3 opt-in |
| `api-services` | LLM, Speech, Graph services |
| `api-testing` | createMockContext, test patterns |
| `api-utils` | Formatting, parsing, security, pagination, scheduling, telemetry helpers |
| `api-telemetry` | OTel catalog: spans, metrics, completion logs, env config, cardinality rules |
| `api-workers` | Cloudflare Workers runtime |

**Chaining skills into pipelines.** When the user wants a multi-phase effort — build this server out, QA-and-fix the surface, update-and-ship — *and you can spawn sub-agents*, `framework-skills/orchestrations/SKILL.md` sequences the task skills above into a gated pipeline with verification at each step. Read it to drive the run. Optional: skip it if you can't orchestrate sub-agents, and ignore it entirely if you were *spawned* as one — you've already been scoped to a single phase.

When you complete a skill's checklist, check the boxes and add a completion timestamp at the end (e.g., `Completed: 2026-03-11`).

---

## Commands

**Runtime:** Scripts use Bun's native TypeScript execution — `bun run <cmd>` is the standard invocation. `npm run <cmd>` also works (npm delegates to bun).

| Command | Purpose |
|:--------|:--------|
| `bun run build` | Compile TypeScript |
| `bun run rebuild` | Clean + build |
| `bun run clean` | Remove build artifacts |
| `bun run devcheck` | Lint + format + typecheck + security + changelog sync |
| `bun run audit:fix` | `bun audit fix` — upgrade vulnerable packages to the lowest safe version within existing ranges (`--dry-run` previews, `--latest` rewrites ranges). First response when `devcheck` flags a transitive advisory; then `bun update <name>`, then `bun dedupe` |
| `bun run audit:refresh` | Delete `bun.lock` and reinstall. Last resort after `audit:fix`, `bun update <name>`, and `bun dedupe` — re-resolves every ranged dep (the framework pin included) and rewrites the lockfile as `lockfileVersion: 2` |
| `bun run lint:mcp` | Run the MCP definition linter standalone (rule catalog: `api-linter` skill) |
| `bun run lint:packaging` | Packaging surface checks — `package.json` `author`, `server.json`/`manifest.json` env-var parity, `.mcpbignore` coverage, plugin manifests, the published `skills/` tree, one `@opentelemetry/api` version for the framework and the OTel SDK (run by devcheck) |
| `bun run list-skills` | Print the skill registry |
| `bun run tree` | Generate directory structure doc |
| `bun run format` | Auto-fix formatting (safe fixes only) |
| `bun run format:unsafe` | Also apply Biome's unsafe autofixes — review the diff; they can change behavior |
| `bun run test` | Run tests (Vitest — use `bun run test`, not `bun test`) |
| `bun run test:coverage` | Run tests with coverage |
| `bun run start:stdio` | Production mode (stdio) |
| `bun run start:http` | Production mode (HTTP) |
| `bun run changelog:build` | Regenerate `CHANGELOG.md` from `changelog/*.md` |
| `bun run changelog:check` | Verify `CHANGELOG.md` is in sync (used by devcheck) |
| `bun run bundle` | Build, pack, and clean a `.mcpb` for one-click Claude Desktop install |
| `bun run release:github` | Create the GitHub Release for the current version |
| `bun run publish-mcp` | Publish `server.json` to the MCP Registry |

**CI is one file.** `.github/workflows/codeql.yml` (scaffolded) is the only GitHub Actions workflow: CodeQL is GitHub-owned end to end, and the file runs only while the repo's CodeQL *default setup* is turned off. Verification — `devcheck`, tests, the release gates — runs locally; don't add a workflow that re-runs it.

---

## Bundling

`npm run bundle` produces a `.mcpb` extension bundle for one-click install in Claude Desktop. `mcpb pack` reads `.mcpbignore`, not `.gitignore`, so every root path the bundle must not ship — source, tests, docs, caches, logs, agent docs, plugin manifests, gitignored local files — needs a root-anchored line there (`/docs/`, never `docs/`, which also strips `node_modules/*/docs/`); `lint:packaging` names each missing or unanchored line. Root `skills/` ships on purpose. The pack step is followed by `scripts/clean-mcpb.ts`, which prunes dev dependencies (`mcpb clean`) and strips five classes of `node_modules/**` content that root-anchored `.mcpbignore` patterns cannot reach: dependency-shipped agent docs — `framework-skills/`, `skills/`, `.claude/`, `.agents/`, `AGENTS.md`, and `CLAUDE.md` at a package's root, and `SKILL.md` anywhere (a `skills/` deeper in a package is runtime code and stays); platform-specific native bindings, which would otherwise lock the bundle to the platform it was packed on; node-gyp build output beside a `binding.gyp` (`config.gypi`, Makefiles, `obj.target/`, `.deps/`, object files and debug symbols), which records the packing machine's paths — compiled `*.node` addons stay; build-only package files — the framework's `changelog/`, `scripts/`, `templates/`, and config bases (`biome.json`, `vitest.config.base.mjs`, `config/tsconfig.base.json`), and `better-sqlite3`'s `deps/` and `src/` C sources; and dependency test suites — a `test/`, `tests/`, or `__tests__/` directory at a package's root, and `*.test.*` and `*.spec.*` scripts anywhere (a `tests/` deeper in a package can be runtime code and stays). A server using DataCanvas therefore ships a portable bundle without the DuckDB native — `@duckdb/node-api` is an optional peer loaded lazily, so canvas tools report an actionable install hint and every other tool works normally. MCPB is stdio-only — HTTP and Cloudflare Workers deployments are unaffected. Consumers who don't need it can delete `manifest.json` and `.mcpbignore`; `lint:packaging` skips cleanly.

**Adding an env var requires both files:** `server.json` (registry discovery, `environmentVariables[]`) and `manifest.json` (bundle install UX, `mcp_config.env` + `user_config`). `lint:packaging` (run by `devcheck`) verifies the env var names match, that every `user_config` option is wired into `mcp_config.env` as `"X": "${user_config.X}"` (the host substitutes nothing else — `"${X}"` reaches the server as that literal string), and that an optional string option carries `"default": ""`.

**README install badges** (Claude Desktop `.mcpb`, Codex, GitHub Copilot) and the `encodeURIComponent` config-generation command are ship-time concerns — run the `polish-docs-meta` skill, which carries the badge format, layout, and generation snippets in `framework-skills/polish-docs-meta/references/readme.md`.

---

## Changelog

Directory-based, grouped by minor series via the `.x` semver-wildcard convention. Source of truth: `changelog/<major.minor>.x/<version>.md` (e.g. `changelog/0.1.x/0.1.0.md`) — one file per release, shipped in the npm package. At release, author the per-version file with a concrete version and date, then run `npm run changelog:build` to regenerate the rollup. `changelog/template.md` is a **pristine format reference** — never edited or moved; read it for the frontmatter + section layout when scaffolding. `CHANGELOG.md` is a **navigation index** (header + link + summary per version), regenerated by `npm run changelog:build` — devcheck hard-fails on drift; never hand-edit it.

Each per-version file opens with YAML frontmatter:

```markdown
---
summary: "One-line headline, ≤350 chars"  # required — powers the rollup index
breaking: false                            # optional — true flags breaking changes
security: false                            # optional — true ONLY for a source-code security fix, never a dependency CVE bump
---

# 0.1.0 — YYYY-MM-DD
...
```

`breaking: true` renders a `· ⚠️ Breaking` badge — use it when consumers must update code on upgrade (signature changes, removed APIs, config renames). `security: true` renders a `· 🛡️ Security` badge and pairs with a `## Security` body section — set it only for a security fix in this server's *own source code*, never for a routine dependency or transitive CVE bump (record those under `## Dependencies`). When both are set, badges render `· ⚠️ Breaking · 🛡️ Security`.

`agent-notes` is an optional free-form field for maintenance agents processing the release downstream. Content here won't appear in the rendered CHANGELOG — it's consumed by agents running the `maintenance` skill. Use it for adoption instructions that don't fit the human-facing sections: new files to create, fields to populate, one-time migration steps. Omit entirely when there's nothing to say.

**Section order:** the Keep a Changelog sequence — Added, Changed, Deprecated, Removed, Fixed, Security — then `Dependencies` last. Include only sections with entries — don't ship empty headers.

**Tag annotations** render as GitHub Release bodies via `--notes-from-tag`. They must be structured markdown — never a flat comma-separated string. Subject omits the version number (GitHub prepends it). See `changelog/template.md` for the full format reference.

---

## Publishing

**Every release goes through a release PR, straight-through** — `git-wrapup`'s "Release PR mode", mode `straight-through`. One run: `git-wrapup` lands the commit stack on `release/<version>`, pushes it, and opens the PR (title = the release commit subject, body = the release digest: theme line, `## Changes`, `## Gates`, changelog link last); `release-and-publish` then fast-forwards `main` locally with `git merge --ff-only`, creates the tag on `main`'s tip, pushes `main` and the tag, deletes the branch, and publishes. A caller's brief may run a given release as `gated` instead — a `release-pr-review` pass on the open PR before `release-and-publish`. **Never merge through the GitHub UI or `gh pr merge`**: squash and rebase-merge are disabled in the repo settings because both rewrite the stack (rebase-merge also strips the SSH signatures), and a merge commit breaks the linear history.

Publish to npm, the MCP Registry, GHCR, and GitHub Releases with the `.mcpb` bundle. The npm identity is `@cyanheads/us-code-mcp-server`; the registry identity is `io.github.cyanheads/us-code-mcp-server`; the display name, Docker image, and bundle name are `us-code-mcp-server`.

---

## Imports

```ts
// Framework — z is re-exported, no separate zod import needed
import { tool, z } from '@cyanheads/mcp-ts-core';
import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';

// src/ imports its own code by relative path
import { getIndexManager } from '../../../services/us-code/index-manager.js';

// tests/ reach src/ through the @/ alias
import { getSectionTool } from '@/mcp-server/tools/definitions/get-section.tool.js';
```

---

## Checklist

- [ ] Zod schemas: all fields have `.describe()`, only JSON-Schema-serializable types
- [ ] Optional text inputs treat a blank value as unset
- [ ] JSDoc `@fileoverview` + `@module` on every file
- [ ] Handlers throw, with a declared `reason`; no `try/catch`
- [ ] `format()` renders every output field
- [ ] Upstream absence stays absent; a fixture covers the sparse case
- [ ] Parsing of caller input stays linear in its length (fuzz tests)
- [ ] A new env var is in `server.json` (both entries), `manifest.json` (`mcp_config.env` and `user_config`), `.claude-plugin/plugin.json` (`userConfig` and `env`), `.codex-plugin/mcp.json` (`env_vars`), `.env.example`, and the README
- [ ] `plugin.json`, `mcp.json`, and the other plugin manifests hold fixed values only, never `""`
- [ ] Any new root dev path has a root-anchored line in `.mcpbignore`; `bun run bundle` and `lint:packaging` pass
- [ ] Changed tool behavior is reflected in `docs/design.md`, the README, and `skills/us-code-guide`
- [ ] `bun run devcheck` passes
