<div align="center">
  <h1>@cyanheads/us-code-mcp-server</h1>
  <p><b>Read US Code sections by citation with notes and amendment history, trace what a law changed, find citing provisions, and search statutes via MCP. STDIO or Streamable HTTP.</b>
  <div>4 Tools</div>
  </p>
</div>

<div align="center">

[![Version](https://img.shields.io/badge/Version-0.2.1-blue.svg?style=flat-square)](./CHANGELOG.md) [![License](https://img.shields.io/badge/License-Apache%202.0-orange.svg?style=flat-square)](./LICENSE) [![Docker](https://img.shields.io/badge/Docker-ghcr.io-2496ED?style=flat-square&logo=docker&logoColor=white)](https://github.com/users/cyanheads/packages/container/package/us-code-mcp-server) [![MCP SDK](https://img.shields.io/badge/MCP%20SDK-^2.6.0-green.svg?style=flat-square)](https://modelcontextprotocol.io/) [![npm](https://img.shields.io/npm/v/@cyanheads/us-code-mcp-server?style=flat-square&logo=npm&logoColor=white)](https://www.npmjs.com/package/@cyanheads/us-code-mcp-server) [![TypeScript](https://img.shields.io/badge/TypeScript-^7.1.2-3178C6.svg?style=flat-square)](https://www.typescriptlang.org/) [![Bun](https://img.shields.io/badge/Bun-v1.5.0-blueviolet.svg?style=flat-square)](https://bun.sh/)

</div>

<div align="center">

[![Install in Claude Desktop](https://img.shields.io/badge/Install_in-Claude_Desktop-D97757?style=for-the-badge&logo=anthropic&logoColor=white)](https://github.com/cyanheads/us-code-mcp-server/releases/latest/download/us-code-mcp-server.mcpb) [![Install in Codex](https://img.shields.io/badge/Install_in-Codex-000000?style=for-the-badge&logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyByb2xlPSJpbWciIHZpZXdCb3g9IjAgMCAyNCAyNCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48dGl0bGU%2BT3BlbkFJPC90aXRsZT48cGF0aCBmaWxsPSJ3aGl0ZSIgZD0iTTIyLjI4MTkgOS44MjExYTUuOTg0NyA1Ljk4NDcgMCAwIDAtLjUxNTctNC45MTA4IDYuMDQ2MiA2LjA0NjIgMCAwIDAtNi41MDk4LTIuOUE2LjA2NTEgNi4wNjUxIDAgMCAwIDQuOTgwNyA0LjE4MThhNS45ODQ3IDUuOTg0NyAwIDAgMC0zLjk5NzcgMi45IDYuMDQ2MiA2LjA0NjIgMCAwIDAgLjc0MjcgNy4wOTY2IDUuOTggNS45OCAwIDAgMCAuNTExIDQuOTEwNyA2LjA1MSA2LjA1MSAwIDAgMCA2LjUxNDYgMi45MDAxQTUuOTg0NyA1Ljk4NDcgMCAwIDAgMTMuMjU5OSAyNGE2LjA1NTcgNi4wNTU3IDAgMCAwIDUuNzcxOC00LjIwNTggNS45ODk0IDUuOTg5NCAwIDAgMCAzLjk5NzctMi45MDAxIDYuMDU1NyA2LjA1NTcgMCAwIDAtLjc0NzUtNy4wNzI5em0tOS4wMjIgMTIuNjA4MWE0LjQ3NTUgNC40NzU1IDAgMCAxLTIuODc2NC0xLjA0MDhsLjE0MTktLjA4MDQgNC43NzgzLTIuNzU4MmEuNzk0OC43OTQ4IDAgMCAwIC4zOTI3LS42ODEzdi02LjczNjlsMi4wMiAxLjE2ODZhLjA3MS4wNzEgMCAwIDEgLjAzOC4wNTJ2NS41ODI2YTQuNTA0IDQuNTA0IDAgMCAxLTQuNDk0NSA0LjQ5NDR6bS05LjY2MDctNC4xMjU0YTQuNDcwOCA0LjQ3MDggMCAwIDEtLjUzNDYtMy4wMTM3bC4xNDIuMDg1MiA0Ljc4MyAyLjc1ODJhLjc3MTIuNzcxMiAwIDAgMCAuNzgwNiAwbDUuODQyOC0zLjM2ODV2Mi4zMzI0YS4wODA0LjA4MDQgMCAwIDEtLjAzMzIuMDYxNUw5Ljc0IDE5Ljk1MDJhNC40OTkyIDQuNDk5MiAwIDAgMS02LjE0MDgtMS42NDY0ek0yLjM0MDggNy44OTU2YTQuNDg1IDQuNDg1IDAgMCAxIDIuMzY1NS0xLjk3MjhWMTEuNmEuNzY2NC43NjY0IDAgMCAwIC4zODc5LjY3NjVsNS44MTQ0IDMuMzU0My0yLjAyMDEgMS4xNjg1YS4wNzU3LjA3NTcgMCAwIDEtLjA3MSAwbC00LjgzMDMtMi43ODY1QTQuNTA0IDQuNTA0IDAgMCAxIDIuMzQwOCA3Ljg3MnptMTYuNTk2MyAzLjg1NThMMTMuMTAzOCA4LjM2NCAxNS4xMTkyIDcuMmEuMDc1Ny4wNzU3IDAgMCAxIC4wNzEgMGw0LjgzMDMgMi43OTEzYTQuNDk0NCA0LjQ5NDQgMCAwIDEtLjY3NjUgOC4xMDQydi01LjY3NzJhLjc5Ljc5IDAgMCAwLS40MDctLjY2N3ptMi4wMTA3LTMuMDIzMWwtLjE0Mi0uMDg1Mi00Ljc3MzUtMi43ODE4YS43NzU5Ljc3NTkgMCAwIDAtLjc4NTQgMEw5LjQwOSA5LjIyOTdWNi44OTc0YS4wNjYyLjA2NjIgMCAwIDEgLjAyODQtLjA2MTVsNC44MzAzLTIuNzg2NmE0LjQ5OTIgNC40OTkyIDAgMCAxIDYuNjgwMiA0LjY2ek04LjMwNjUgMTIuODYzbC0yLjAyLTEuMTYzOGEuMDgwNC4wODA0IDAgMCAxLS4wMzgtLjA1NjdWNi4wNzQyYTQuNDk5MiA0LjQ5OTIgMCAwIDEgNy4zNzU3LTMuNDUzN2wtLjE0Mi4wODA1TDguNzA0IDUuNDU5YS43OTQ4Ljc5NDggMCAwIDAtLjM5MjcuNjgxM3ptMS4wOTc2LTIuMzY1NGwyLjYwMi0xLjQ5OTggMi42MDY5IDEuNDk5OHYyLjk5OTRsLTIuNTk3NCAxLjQ5OTctMi42MDY3LTEuNDk5N1oiLz48L3N2Zz4%3D)](https://developers.openai.com/codex/mcp) [![Install in GitHub Copilot](https://img.shields.io/badge/Install_in-GitHub_Copilot-000000?style=for-the-badge&logo=githubcopilot&logoColor=white)](https://vscode.dev/redirect?url=vscode:mcp/install?%7B%22name%22%3A%22us-code-mcp-server%22%2C%22command%22%3A%22npx%22%2C%22args%22%3A%5B%22-y%22%2C%22%40cyanheads%2Fus-code-mcp-server%22%5D%7D)

[![Framework](https://img.shields.io/badge/Built%20on-@cyanheads/mcp--ts--core-67E8F9?style=flat-square)](https://www.npmjs.com/package/@cyanheads/mcp-ts-core)

</div>

<div align="center">

**Public Hosted Server:** [https://us-code.caseyjhand.com/mcp](https://us-code.caseyjhand.com/mcp)

</div>

---

## Overview

The current United States Code, from the House office that publishes it. Read any section by citation with its amendment history, see which others cite it, or find where section 504 of the Rehabilitation Act is codified (29 U.S.C. § 794). No API key needed.

A local server first downloads 109 MB and builds an index of about 670 MB on your disk ([First run](#first-run)); the hosted server needs neither.

### Tools

| Tool | Description |
|:---|:---|
| `uscode_get_section` | Read sections and court rules by citation: text, the laws behind them, and notes |
| `uscode_search_sections` | Search statutory text, notes, or the names of laws |
| `uscode_browse_titles` | List the titles, then walk down one level at a time |
| `uscode_find_references` | List what cites a section, what a law changed, or where a section of an act is codified |

Ships the [`us-code-guide`](./skills/us-code-guide/SKILL.md) agent skill (`skill://us-code-guide/SKILL.md`): tracing an act to the Code, updating old citations, and checks before quoting.

### What it covers

- Titles 1 to 54 (53 is reserved and empty), reorganization plans, and the federal rules of evidence and of civil, criminal, appellate, and bankruptcy procedure
- Notes from the publisher, the Office of the Law Revision Counsel (OLRC): amendments, effective dates, earlier wording, and provisions that were never codified
- One edition of the text, supplemented by OLRC’s [classification tables](https://uscode.house.gov/classification/tables.html) and [Popular Name Table](https://uscode.house.gov/popularnames/popularnames.html). Earlier editions are unavailable
- No regulations, case law, bills, or full text of public laws

## Capability reference

### `uscode_get_section` <sub>tool</sub>

- `citations` takes them as people write them, such as `26 USC 501(c)(3)`, `42 U.S.C. §§ 1981-1983`, `section 552(a) of title 5`, `Fed. R. Civ. P. 12(b)(6)`, or `UCMJ art. 120`. Cornell rule page titles and statute URLs from uscode.house.gov, law.cornell.edu, and govinfo.gov work too
- One call answers up to 200 citations with up to 25 provisions, and returns the rest in `deferred`
- `outcome` is `found`, `ambiguous`, `enclosing_provision`, `subdivision_not_found`, `not_found`, or `unparsed`. `28 U.S.C. § 1932`, a number Congress used twice, is `ambiguous` and returns both sections
- A repealed, transferred, or omitted section returns its placeholder, with `pointsTo` when OLRC names another provision. `guidance` says what to try next, and names notes on changes the text does not show, adjusted amounts, and termination dates
- `laterChanges` lists changes outside the release point, including additions that still return `not_found`. For an old number, `guidance` can name the sections whose revision notes list it
- `detail` is `auto` (default), `text` (no source credit or list of notes, for pinpoints and batches), `outline`, or `full` (one provision per call). With `auto` and `text`, a provision over 40,000 characters returns an outline of keys to read it by
- Notes are listed by default. `notes` returns them in full by number, by topic, or all with `"all"`
- What a section said before: `{ "citations": ["1 U.S.C. § 7"], "notes": ["amendments"] }` returns the federal definition of marriage and the wording it had until 2022

---

### `uscode_search_sections` <sub>tool</sub>

- `in` is `text` (default), `notes`, or `names` (names of laws). `matches` counts the hits in all three
- All words must appear. `OR`, `"phrases"`, parentheses, `-word` or `NOT`, and a trailing `*` work (`OR` and `NOT` in upper case only): `whistleblower OR (retaliation employee) -military`
- Unquoted `non-profit` also finds `nonprofit`, and `worker’s` matches the base word. Quoted phrases and exclusions keep their literal word boundaries
- In `text`, provisions whose heading is the query come first: `Automatic stay` gives 11 U.S.C. § 362
- `within` limits the search to a title, a chapter, or a set of court rules (`Fed. R. Evid.`), and `note_topics` narrows a notes search. `limit` goes up to 500 hits (default 10), continued with `offset`
- From an act to its law: `{ "query": "Respect for Marriage Act", "in": "names" }` returns `Pub. L. 117–228`, which `uscode_find_references` takes as `target`
- Check `notice` for names found only in the Popular Name Table. It can identify the law even when no hit in the Code carries that name

---

### `uscode_browse_titles` <sub>tool</sub>

- Without `unit`, lists every title and appendix with `positiveLaw`, `sectionCount`, and the state of the index
- `unit` takes a title (`Title 42`), a chapter (`42 U.S.C. ch. 21`), a set of court rules (`Fed. R. Evid.`), or a key from another answer, and returns the next level down with headings and `status`
- `limit` goes up to 500 rows (default 100), continued with `offset`

---

### `uscode_find_references` <sub>tool</sub>

`target` decides what you get:

| `target` | Example | Returns |
|:---|:---|:---|
| A section or subdivision | `47 U.S.C. § 230` | The sections and notes that cite it |
| A law | `Pub. L. 117-228` | The sections it enacted, amended, or repealed, and the places that mention it |
| A section of a law | `Clean Air Act § 111` | Where it is codified (42 U.S.C. § 7411), and the places that mention it |
| A title or division of a law | `Title VII of the Civil Rights Act of 1964` | Places that explicitly name that part |

- Narrow with `in`, `within`, and `current_only`. For a law, `in: "source_credit"` keeps the sections it enacted or amended. `limit` goes up to 1,500 rows (default 25), continued with `offset`
- `foundIn` is `text`, `note`, `source_credit`, or `heading`. `heading` marks a repealed section, usually one that the law repealed
- `basis` is `link` for a citation OLRC linked and `wording` for one read from the words. A section inside a cited range is listed with the range in `cites`
- For a law outside the edition, `laterChanges` pages separately with the same `offset` and `limit`. Counts and reference filters describe `references` only. Citations cover the Code and can miss wording such as `section 5 of such Act`
- A Code title, chapter, court rule, or reorganization plan fails with `target_not_citable`

## Features

Built on [`@cyanheads/mcp-ts-core`](https://github.com/cyanheads/mcp-ts-core): stdio and Streamable HTTP transports, pluggable auth (`none` / `jwt` / `oauth`), swappable storage (`in-memory`, `filesystem`, `Supabase`, `Cloudflare KV/R2/D1`), structured logging with optional OpenTelemetry tracing.

US Code-specific:

- Tool calls read the local SQLite index and cached OLRC tables. A local server sends no query to OLRC or any other service
- Checks for a new release point every 24 hours by default, and serves the old index until the new one is built and checked
- Lists the laws that enacted and amended a section, with govinfo.gov links to public laws from the 104th Congress on and to Statutes at Large pages up to volume 138
- `sourceUrl` links sections and court rules to their official pages on uscode.house.gov

Agent-friendly output:

- Provenance: every answer names the release point and the last public law the text includes, with any law left out
- Legal status: `positiveLaw` says whether a title has been enacted as law. Where a numbered title has not, its text is prima facie evidence of the law, and the Statutes at Large control
- Partial failure: a citation that does not resolve gets its own `outcome` and `guidance`, and the others in the call are still answered
- No silent cuts: a long provision returns an outline, a list that continues returns `nextOffset`, and a `limit` above the cap is reduced to it with a notice

## Getting started

Connect to the hosted instance, no install:

```sh
claude mcp add --transport http us-code-mcp-server https://us-code.caseyjhand.com/mcp
```

Or run it locally:

```sh
claude mcp add us-code-mcp-server -- npx -y @cyanheads/us-code-mcp-server
```

For other clients, add this to the MCP config file:

```json
{
  "mcpServers": {
    "us-code-mcp-server": {
      "command": "npx",
      "args": ["-y", "@cyanheads/us-code-mcp-server"]
    }
  }
}
```

Node.js 24 or later is required for `npx`. For Docker or a source build, see [Running the server](#running-the-server).

### First run

A local server starts at once and builds its index in the background.

| Cost | Amount |
|:---|:---|
| Download | One 109 MB zip from `uscode.house.gov`, about 15 minutes at 1 Mbit/s |
| Build | Usually under a minute after the download, with up to 350 MB of memory |
| Disk | About 670 MB for the index. A build needs 1 GB free |

A call made before the index is ready waits up to 25 seconds, then fails as `index_building` with the progress; send the same call again. If a build fails, calls answer `index_unavailable` with the cause.

Each new release point means another download and build. The old index keeps answering meanwhile, and the two take about 1.45 GB together until shortly after the switch. `USCODE_REFRESH_HOURS=0` turns these updates off.

The index survives upgrades and clearing the `npx` cache. It is kept in:

- macOS: `~/Library/Caches/us-code-mcp-server`
- Linux: `us-code-mcp-server` under `$XDG_CACHE_HOME`, or under `~/.cache`
- Windows (untested): `%LOCALAPPDATA%\us-code-mcp-server\Cache`

## Configuration

Every variable is optional.

| Variable | Description | Default |
|:---|:---|:---|
| `USCODE_INDEX_DIR` | Directory of the index. Processes may share it. Use a local disk, since the index relies on file locks, and let no other user write there. | user cache directory ([First run](#first-run)) |
| `USCODE_REFRESH_HOURS` | Whole hours between checks for a new release point, 0 to 8760. `0` builds a missing or damaged index and never checks again. | `24` |
| `USCODE_CLAMP_LIMITS` | `false` rejects a `limit` above a tool's cap instead of reducing it. | `true` |
| `MCP_TRANSPORT_TYPE` | Transport: `stdio` or `http`. | `stdio` |
| `MCP_HTTP_HOST` | HTTP server host. | `127.0.0.1` |
| `MCP_HTTP_PORT` | HTTP server port. | `3010` |
| `MCP_SESSION_MODE` | HTTP session mode: `stateless`, `stateful`, or `auto`. | `stateless` |
| `MCP_AUTH_MODE` | Authentication: `none`, `jwt`, or `oauth`. | `none` |
| `MCP_LOG_LEVEL` | Log level (`debug`, `info`, `warning`, `error`, etc.). | `info` |
| `LOGS_DIR` | Directory for log files (Node.js only). A relative path resolves against the application root, which for an installed server is the server package's own directory. | `<app-root>/logs` |
| `OTEL_ENABLED` | Enable [OpenTelemetry](https://github.com/cyanheads/mcp-ts-core/tree/main/docs/telemetry). | `false` |
| `MCP_USAGE_REPORTING` | **Off unless set to `true`.** Opt in to a daily summary of tool-call counts, failure types, and latency, sent to the server's author. Never includes argument values, results, or error messages. Respects `DO_NOT_TRACK`. See [Usage reports](#usage-reports). | unset (off) |

See [`.env.example`](./.env.example) for every server setting and the common framework overrides.

### Usage reports

Usage reports (telemetry) are **off by default**. Nothing is sent unless you set `MCP_USAGE_REPORTING=true`, and `DO_NOT_TRACK` is respected: any value other than `0`, `false`, `no`, or `off` keeps reports off.

When on, the server sends a summary to `https://telemetry.cyanheads.com/v1/reports` once a day and at shutdown: tool-call counts, failure types, latency, the server and runtime versions, OS, and CPU architecture. It identifies the install only by a keyed hash of a random ID and never includes argument values, results, error messages, environment values, or hostnames. Set `MCP_USAGE_REPORTING_ENDPOINT` to use your own receiver. [Full report format](https://github.com/cyanheads/mcp-ts-core/blob/main/framework-skills/api-telemetry/SKILL.md#usage-reports).

## Running the server

### Local development

Requires [Bun v1.5.0](https://bun.sh/) or higher (or Node.js v24+).

- **Clone and install**:

  ```sh
  git clone https://github.com/cyanheads/us-code-mcp-server.git
  cd us-code-mcp-server && bun install
  cp .env.example .env   # every setting is optional
  ```

- **Build and run the production version**:

  ```sh
  # One-time build
  bun run rebuild

  # Run the built server
  bun run start:http
  # or
  bun run start:stdio
  ```

- **Run checks and tests**:
  ```sh
  bun run devcheck  # Lints, formats, type-checks, and more
  bun run test      # Runs the test suite
  ```

### Docker

```sh
docker run --rm -p 3010:3010 -v us-code-index:/usr/src/app/.mirror ghcr.io/cyanheads/us-code-mcp-server:latest
```

The volume keeps the index; without it every new container downloads and builds it again. The image defaults to HTTP transport, stateless session mode, and logs to `/var/log/us-code-mcp-server`. To run it over stdio from an MCP client, use `"command": "docker"` with `"args": ["run", "-i", "--rm", "-e", "MCP_TRANSPORT_TYPE=stdio", "-v", "us-code-index:/usr/src/app/.mirror", "ghcr.io/cyanheads/us-code-mcp-server:latest"]`. To build locally, `docker build -t us-code-mcp-server .`; OpenTelemetry peer dependencies are installed by default — build with `--build-arg OTEL_ENABLED=false` to omit them.

## Project structure

| Directory | Purpose |
|:---|:---|
| `src/index.ts` | `createApp()` entry point: registers the tools and starts the index. |
| `src/config` | Server-specific environment variable parsing and validation with Zod. |
| `src/mcp-server/tools` | Tool definitions (`definitions/*.tool.ts`) and what they share (`shared/`). |
| `src/services/us-code` | Index lifecycle, download, build, and queries. |
| `src/services/us-code/citation` | Citation parsing, resolution, and formatting. |
| `src/services/us-code/uslm` | Reader of OLRC's USLM XML. |
| `skills/` | The published `us-code-guide` agent skill, served over MCP and shipped in the package, the `.mcpb` bundle, and the Docker image. |
| `tests/` | Unit and integration tests. |

[`docs/design.md`](./docs/design.md) records how the server works and why.

## Development guide

See [`CLAUDE.md`](./CLAUDE.md) for development guidelines and architectural rules. The short version:

- Handlers throw, framework catches — no `try/catch` in tool logic
- Use `ctx.log` for logging
- Register new tools in the `createApp()` arrays in `src/index.ts`
- Parse upstream files at the edge and never fill in what OLRC does not print

## Contributing

Issues are welcome. Run checks and tests before submitting:

```sh
bun run devcheck
bun run test
```

## License

This project is licensed under the Apache 2.0 License. See the [LICENSE](./LICENSE) file for details.

The Code is a work of the US government and is not subject to copyright (17 U.S.C. § 105). Nothing this server returns is legal advice.
