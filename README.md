<div align="center">
  <h1>@cyanheads/us-code-mcp-server</h1>
  <p><b>Read US Code sections by citation with notes and amendment history, trace what a law changed, find citing provisions, and search statutes via MCP. STDIO or Streamable HTTP.</b>
  <div>4 Tools</div>
  </p>
</div>

<div align="center">

[![Version](https://img.shields.io/badge/Version-0.2.0-blue.svg?style=flat-square)](./CHANGELOG.md) [![License](https://img.shields.io/badge/License-Apache%202.0-orange.svg?style=flat-square)](./LICENSE) [![Docker](https://img.shields.io/badge/Docker-ghcr.io-2496ED?style=flat-square&logo=docker&logoColor=white)](https://github.com/users/cyanheads/packages/container/package/us-code-mcp-server) [![MCP SDK](https://img.shields.io/badge/MCP%20SDK-^2.5.0-green.svg?style=flat-square)](https://modelcontextprotocol.io/) [![npm](https://img.shields.io/npm/v/@cyanheads/us-code-mcp-server?style=flat-square&logo=npm&logoColor=white)](https://www.npmjs.com/package/@cyanheads/us-code-mcp-server) [![TypeScript](https://img.shields.io/badge/TypeScript-^7.1.2-3178C6.svg?style=flat-square)](https://www.typescriptlang.org/) [![Bun](https://img.shields.io/badge/Bun-v1.4.4-blueviolet.svg?style=flat-square)](https://bun.sh/)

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

The United States Code as the House Office of the Law Revision Counsel (OLRC) publishes it: 53 titles, the appendices with the federal court rules and reorganization plans, and OLRC's notes. Read a provision by citation, down to the subsection, with its source credit and amendment history. Search statutory text, notes, and the names of laws, list what cites a section, or start from an act: section 504 of the Rehabilitation Act leads to 29 U.S.C. § 794. Runs as a stdio process, a local Streamable HTTP server, or the public hosted endpoint above, without an API key. Ships the `us-code-guide` agent skill (`skill://us-code-guide/SKILL.md`), which MCP clients read for tracing an act to the Code, updating old citations, finding earlier wording, and checking before they say that nothing cites a section.

On first run a local server downloads the current Code (109 MB) and builds a local index of about 670 MB; see [First run](#first-run). It holds only OLRC's current release point, so there is no text as of a past date. Regulations, case law, and the text of public laws are not covered. It is not legal advice.

### Tools

| Tool | Description |
|:---|:---|
| `uscode_get_section` | Read provisions by citation: text, source credit, and notes |
| `uscode_search_sections` | Search statutory text, OLRC's notes, or the names of laws |
| `uscode_browse_titles` | List the titles, then walk down one level at a time |
| `uscode_find_references` | List what cites a section, what a law changed, or where a section of an act is codified |

## Capability reference

### `uscode_get_section` <sub>tool</sub>

- `citations` takes any number of citations, keys, or statute URLs from uscode.house.gov, law.cornell.edu, or govinfo.gov: `26 USC 501(c)(3)`, `42 U.S.C. §§ 1981-1983`, `section 552(a) of title 5`, `18 U.S.C. App. 3 § 4`. One call answers up to 200 of them with up to 25 provisions and returns the rest in `deferred`
- Also read: lists and ranges of subdivisions (`5 U.S.C. § 552(b)(6), (7)(C)`, `5 U.S.C. § 552(b)(1) to (9)`, `Fed. R. Civ. P. 12(b)(6), 12(c)`), two citations in one string (`42 U.S.C. § 1983 and 28 U.S.C. § 1343`), `UCMJ art. 120`, a section with its act in front (`Clean Air Act, 42 U.S.C. § 7401`), a heading behind (`18 U.S.C. § 2: Principals`), and `Fed. R. Evid. 702 advisory committee's note to 2000 amendment`
- `guidance` names the notes that record a change the text does not show
- Each result has an `outcome`: `found`, `ambiguous`, `enclosing_provision`, `subdivision_not_found`, `not_found`, or `unparsed`. A number that Congress used twice, such as `28 U.S.C. § 1932`, is `ambiguous` and returns both sections, each with its own key. A repealed, transferred, or omitted section returns its placeholder, with `pointsTo` when OLRC names another provision. When a number once belonged to a section that was renumbered, `guidance` says where that one is now
- `detail` is `auto` (a provision over 40,000 characters returns an outline of keys to read it by), `outline`, or `full` (whole text, one provision per call). Notes are listed by default; `notes` returns them in full by number, by topic such as `amendments` or `effectiveDateOfAmendment`, or all with `"all"`

---

### `uscode_search_sections` <sub>tool</sub>

- `in` is `text` (headings and statutory text, without repealed and other placeholders), `notes` (amendment history, effective dates, earlier wording, uncodified provisions), or `names` (names of laws). Every answer counts the `matches` in all three
- All words must appear. `OR`, `"phrases"`, parentheses to group (`marriage OR (civil action)`), `-word` or `NOT`, and a trailing `*` on three or more letters are supported. `within` scopes to a title or chapter, and `note_topics` narrows a notes search
- 10 hits by default, up to 500, continued with `offset`. A `names` hit usually carries the `law` that has the name, which `uscode_find_references` takes as `target`. Acronyms that OLRC does not print as names, such as `HIPAA`, are found in `text` or `notes`

---

### `uscode_browse_titles` <sub>tool</sub>

- With no `unit`, lists every title and appendix with `positiveLaw`, `sectionCount`, and the state of the index. `unit` takes a title, a chapter, or a key, such as `Title 42` or `42 U.S.C. ch. 21`
- Returns the next level down with headings and `status`: 100 rows by default, up to 500, continued with `offset`

---

### `uscode_find_references` <sub>tool</sub>

- `target` is a section or subdivision (`47 U.S.C. § 230`), a law (`Pub. L. 117-228`, `June 6, 1934, ch. 404`), or a section of a law (`Clean Air Act § 111`, `Pub. L. 93-112, § 504`, `R.S. § 1979`). Filter with `in` (`any`, `text`, `notes`, and for laws `source_credit` or `heading`), `within`, and `current_only`
- Each row has `foundIn`, `cites`, and `basis`: `link` for a citation that OLRC linked, `wording` for one read from the words. For a law, `source_credit` means it enacted or amended the section, and `heading` means the heading of a repealed provision names it, as a rule because it made the repeal. 25 rows by default, up to 1,500, continued with `offset`
- Covers citations inside the Code only. A section inside a cited range is listed with the range in `cites`. It misses a citation such as `section 5 of such Act`. A title, chapter, court rule, or plan as `target` fails as `target_not_citable`

## Features

Built on [`@cyanheads/mcp-ts-core`](https://github.com/cyanheads/mcp-ts-core): stdio and Streamable HTTP transports, pluggable auth (`none` / `jwt` / `oauth`), swappable storage (`in-memory`, `filesystem`, `Supabase`, `Cloudflare KV/R2/D1`), structured logging with optional OpenTelemetry tracing.

US Code-specific:

- Tool calls are answered from a local SQLite index built from OLRC's USLM XML, so no query is sent to OLRC or another service
- Checks OLRC for a new release point every 24 hours by default, and keeps serving the old index until the new one is built and checked
- Reads court rules, appendix acts, and reorganization plans by citation, as well as sections of the numbered titles
- Returns source credits as printed and as a list of laws, many with govinfo.gov links to the public law (104th Congress and later) or its Statutes at Large page

Agent-friendly output:

- Provenance: every answer names the publisher, the release point, and what the text is current through, exclusions included. `positiveLaw` says whether a title has been enacted as law; where a numbered title has not, its text is prima facie evidence of the law and the Statutes at Large control
- Partial failure: a citation that does not resolve is a result of its own with `guidance` on what to try, and the other citations in the call are still answered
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

The server starts at once and builds the index in the background.

| Cost | Amount |
|:---|:---|
| Download | One 109 MB zip from `uscode.house.gov` |
| Time to the first answer | About 1 to 1.5 minutes on a fast connection, about half of it the build. At 1 Mbit/s the download alone takes about 15 minutes |
| Disk | About 670 MB for the index, near 780 MB while the first one is built |
| Memory | About 350 MB at the peak of a build, about 100 MB idle |

A call made before the index is ready waits up to 25 seconds, then fails as `index_building` with the progress; call again with the same arguments. A failed build answers `index_unavailable` with the cause. A damaged index is noticed at the first call that reads the damage and is built again (another 109 MB); after two repairs in a row within a day, the server waits a day before the next one and says to check the disk.

When OLRC publishes a new release point, the server downloads and builds again. The old index keeps answering meanwhile. Until shortly after the switch the two take about 1.45 GB of disk, and a build starts only with 1 GB free.

The index lives in the user's cache directory, so it survives upgrades and clearing the `npx` cache: `~/Library/Caches/us-code-mcp-server` (macOS), `$XDG_CACHE_HOME` or `~/.cache`, then `us-code-mcp-server` (Linux), or `%LOCALAPPDATA%\us-code-mcp-server\Cache` (Windows, not yet tested). Keep it on a local disk, since it relies on file locks.

## Configuration

Every variable is optional.

| Variable | Description | Default |
|:---|:---|:---|
| `USCODE_INDEX_DIR` | Directory of the index. Processes may share it. Use a local disk, and let no other user write there. | user cache directory |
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

Requires [Bun v1.4.4](https://bun.sh/) or higher (or Node.js v24+).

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
