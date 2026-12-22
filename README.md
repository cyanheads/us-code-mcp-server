<div align="center">
  <h1>@cyanheads/us-code-mcp-server</h1>
  <p><b>Resolve US Code citations, read sections with their notes and amendment history, search statutes, and find citing provisions via MCP. STDIO or Streamable HTTP.</b>
  <div>4 Tools</div>
  </p>
</div>

<div align="center">

[![Version](https://img.shields.io/badge/Version-0.1.0-blue.svg?style=flat-square)](./CHANGELOG.md) [![License](https://img.shields.io/badge/License-Apache%202.0-orange.svg?style=flat-square)](./LICENSE) [![Docker](https://img.shields.io/badge/Docker-ghcr.io-2496ED?style=flat-square&logo=docker&logoColor=white)](https://github.com/users/cyanheads/packages/container/package/us-code-mcp-server) [![MCP SDK](https://img.shields.io/badge/MCP%20SDK-^2.5.0-green.svg?style=flat-square)](https://modelcontextprotocol.io/) [![npm](https://img.shields.io/npm/v/@cyanheads/us-code-mcp-server?style=flat-square&logo=npm&logoColor=white)](https://www.npmjs.com/package/@cyanheads/us-code-mcp-server) [![TypeScript](https://img.shields.io/badge/TypeScript-^7.1.2-3178C6.svg?style=flat-square)](https://www.typescriptlang.org/) [![Bun](https://img.shields.io/badge/Bun-v1.4.4-blueviolet.svg?style=flat-square)](https://bun.sh/)

</div>

<div align="center">

[![Install in Claude Desktop](https://img.shields.io/badge/Install_in-Claude_Desktop-D97757?style=for-the-badge&logo=anthropic&logoColor=white)](https://github.com/cyanheads/us-code-mcp-server/releases/latest/download/us-code-mcp-server.mcpb) [![Install in Codex](https://img.shields.io/badge/Install_in-Codex-000000?style=for-the-badge&logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyByb2xlPSJpbWciIHZpZXdCb3g9IjAgMCAyNCAyNCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48dGl0bGU%2BT3BlbkFJPC90aXRsZT48cGF0aCBmaWxsPSJ3aGl0ZSIgZD0iTTIyLjI4MTkgOS44MjExYTUuOTg0NyA1Ljk4NDcgMCAwIDAtLjUxNTctNC45MTA4IDYuMDQ2MiA2LjA0NjIgMCAwIDAtNi41MDk4LTIuOUE2LjA2NTEgNi4wNjUxIDAgMCAwIDQuOTgwNyA0LjE4MThhNS45ODQ3IDUuOTg0NyAwIDAgMC0zLjk5NzcgMi45IDYuMDQ2MiA2LjA0NjIgMCAwIDAgLjc0MjcgNy4wOTY2IDUuOTggNS45OCAwIDAgMCAuNTExIDQuOTEwNyA2LjA1MSA2LjA1MSAwIDAgMCA2LjUxNDYgMi45MDAxQTUuOTg0NyA1Ljk4NDcgMCAwIDAgMTMuMjU5OSAyNGE2LjA1NTcgNi4wNTU3IDAgMCAwIDUuNzcxOC00LjIwNTggNS45ODk0IDUuOTg5NCAwIDAgMCAzLjk5NzctMi45MDAxIDYuMDU1NyA2LjA1NTcgMCAwIDAtLjc0NzUtNy4wNzI5em0tOS4wMjIgMTIuNjA4MWE0LjQ3NTUgNC40NzU1IDAgMCAxLTIuODc2NC0xLjA0MDhsLjE0MTktLjA4MDQgNC43NzgzLTIuNzU4MmEuNzk0OC43OTQ4IDAgMCAwIC4zOTI3LS42ODEzdi02LjczNjlsMi4wMiAxLjE2ODZhLjA3MS4wNzEgMCAwIDEgLjAzOC4wNTJ2NS41ODI2YTQuNTA0IDQuNTA0IDAgMCAxLTQuNDk0NSA0LjQ5NDR6bS05LjY2MDctNC4xMjU0YTQuNDcwOCA0LjQ3MDggMCAwIDEtLjUzNDYtMy4wMTM3bC4xNDIuMDg1MiA0Ljc4MyAyLjc1ODJhLjc3MTIuNzcxMiAwIDAgMCAuNzgwNiAwbDUuODQyOC0zLjM2ODV2Mi4zMzI0YS4wODA0LjA4MDQgMCAwIDEtLjAzMzIuMDYxNUw5Ljc0IDE5Ljk1MDJhNC40OTkyIDQuNDk5MiAwIDAgMS02LjE0MDgtMS42NDY0ek0yLjM0MDggNy44OTU2YTQuNDg1IDQuNDg1IDAgMCAxIDIuMzY1NS0xLjk3MjhWMTEuNmEuNzY2NC43NjY0IDAgMCAwIC4zODc5LjY3NjVsNS44MTQ0IDMuMzU0My0yLjAyMDEgMS4xNjg1YS4wNzU3LjA3NTcgMCAwIDEtLjA3MSAwbC00LjgzMDMtMi43ODY1QTQuNTA0IDQuNTA0IDAgMCAxIDIuMzQwOCA3Ljg3MnptMTYuNTk2MyAzLjg1NThMMTMuMTAzOCA4LjM2NCAxNS4xMTkyIDcuMmEuMDc1Ny4wNzU3IDAgMCAxIC4wNzEgMGw0LjgzMDMgMi43OTEzYTQuNDk0NCA0LjQ5NDQgMCAwIDEtLjY3NjUgOC4xMDQydi01LjY3NzJhLjc5Ljc5IDAgMCAwLS40MDctLjY2N3ptMi4wMTA3LTMuMDIzMWwtLjE0Mi0uMDg1Mi00Ljc3MzUtMi43ODE4YS43NzU5Ljc3NTkgMCAwIDAtLjc4NTQgMEw5LjQwOSA5LjIyOTdWNi44OTc0YS4wNjYyLjA2NjIgMCAwIDEgLjAyODQtLjA2MTVsNC44MzAzLTIuNzg2NmE0LjQ5OTIgNC40OTkyIDAgMCAxIDYuNjgwMiA0LjY2ek04LjMwNjUgMTIuODYzbC0yLjAyLTEuMTYzOGEuMDgwNC4wODA0IDAgMCAxLS4wMzgtLjA1NjdWNi4wNzQyYTQuNDk5MiA0LjQ5OTIgMCAwIDEgNy4zNzU3LTMuNDUzN2wtLjE0Mi4wODA1TDguNzA0IDUuNDU5YS43OTQ4Ljc5NDggMCAwIDAtLjM5MjcuNjgxM3ptMS4wOTc2LTIuMzY1NGwyLjYwMi0xLjQ5OTggMi42MDY5IDEuNDk5OHYyLjk5OTRsLTIuNTk3NCAxLjQ5OTctMi42MDY3LTEuNDk5N1oiLz48L3N2Zz4%3D)](https://developers.openai.com/codex/mcp) [![Install in GitHub Copilot](https://img.shields.io/badge/Install_in-GitHub_Copilot-000000?style=for-the-badge&logo=githubcopilot&logoColor=white)](https://vscode.dev/redirect?url=vscode:mcp/install?%7B%22name%22%3A%22us-code-mcp-server%22%2C%22command%22%3A%22npx%22%2C%22args%22%3A%5B%22-y%22%2C%22%40cyanheads%2Fus-code-mcp-server%22%5D%7D)

[![Framework](https://img.shields.io/badge/Built%20on-@cyanheads/mcp--ts--core-67E8F9?style=flat-square)](https://www.npmjs.com/package/@cyanheads/mcp-ts-core)

</div>

---

## Overview

The United States Code as the House Office of the Law Revision Counsel (OLRC) publishes it: 53 titles, the appendices with their court rules and reorganization plans, and OLRC's notes. Resolve a citation down to the subsection, read the text with its source credit and amendment history, search statutes and names of laws, and list the provisions that cite a section or a law. Runs as a stdio process or a Streamable HTTP server that you host. Ships the `us-code-guide` agent skill (`skill://us-code-guide/SKILL.md`), which covers going from a section of an act to the Code, updating old citations, finding earlier wording, and the checks to make before saying that nothing cites a section.

No API key is needed. On first run the server downloads the current Code from OLRC (109 MB) and builds a local index of about 670 MB, so read [First run](#first-run) before installing.

What it does not do:

- It holds one release point, the current one. There are no earlier editions and no text as of a past date.
- There are no regulations, no case law, and no text of public laws.
- It is not legal advice.

Editorial notes, footnotes, and the classification of laws into the titles that are not positive law are OLRC's work. The text of the Code is in the public domain (17 U.S.C. 105).

### Tools

| Tool | Description |
|:---|:---|
| `uscode_get_section` | Resolve citations and read the provision, its source credit, and its notes |
| `uscode_search_sections` | Search statutory text, OLRC's notes, or the names of laws |
| `uscode_browse_titles` | List the titles, then walk down one level at a time |
| `uscode_find_references` | List the provisions that cite a section, what a law changed, or where a section of an act is codified |

## Examples

Answers are from release point `119-162not155`, shortened with `…`. Every answer also carries the `release` it comes from.

Read a citation:

```jsonc
// uscode_get_section { "citations": ["42 U.S.C. § 1983"] }
{
  "release": {
    "publisher": "Office of the Law Revision Counsel, U.S. House of Representatives",
    "releasePoint": "119-162not155",
    "currentThrough": "Public Law 119-162, except for Public Law 119-155"
  },
  "results": [{
    "input": "42 U.S.C. § 1983",
    "outcome": "found",
    "units": [{
      "key": "/us/usc/t42/s1983",
      "citation": "42 U.S.C. § 1983",
      "heading": "Civil action for deprivation of rights",
      "status": "current",
      "title": { "number": "42", "name": "THE PUBLIC HEALTH AND WELFARE", "positiveLaw": false },
      "characters": 887,
      "text": "Every person who, under color of any statute, ordinance, regulation, custom, or usage, of any State …",
      "sourceCredit": "(R.S. § 1979; Pub. L. 96–170, § 1, Dec. 29, 1979, 93 Stat. 1284; …)",
      "noteCount": 3,
      "notes": [
        …
        { "number": 2, "topic": "amendments", "heading": "Amendments", "characters": 487, … },
        …
      ],
      …
    }]
  }],
  …
}
```

Find where section 504 of the Rehabilitation Act is codified. The name gives the law, and the law with its section gives the Code section:

```jsonc
// uscode_search_sections { "query": "Rehabilitation Act of 1973", "in": "names" }
{
  "hits": [{
    "citation": "29 U.S.C. § 701",
    "name": "Rehabilitation Act of 1973",
    "law": "Pub. L. 93–112",
    …
  }],
  "totalCount": 1,
  "matches": { "text": 120, "notes": 196, "names": 1 },
  …
}

// uscode_find_references { "target": "Pub. L. 93-112, § 504", "in": "source_credit" }
{
  "references": [{
    "citation": "29 U.S.C. § 794",
    "heading": "Nondiscrimination under Federal grants and programs",
    "foundIn": "source_credit",
    "cites": "title V, § 504",
    "basis": "link",
    …
  }],
  "totalCount": 1,
  …
}
```

A number that Congress used twice returns both sections, each with its own key:

```jsonc
// uscode_get_section { "citations": ["28 U.S.C. § 1932"], "detail": "outline" }
{
  "results": [{
    "outcome": "ambiguous",
    "guidance": "28 U.S.C. § 1932 names 2 provisions. Use the key of the one you want: /us/usc/t28/s1932~1 (Judicial Panel on Multidistrict Litigation); /us/usc/t28/s1932~2 (Revocation of earned release credit).",
    …
  }],
  …
}
```

## Capability reference

### `uscode_get_section` <sub>tool</sub>

- `citations` takes 1 to 200 citations, keys, or uscode.house.gov URLs, such as `26 USC 501(c)(3)`, `section 552(a) of title 5`, `Fed. R. Civ. P. 12(b)(6)`, or `18 U.S.C. App. 3 § 4`. One call reads up to 25 provisions and returns the rest in `deferred`
- Each result has an `outcome`: `found`, `ambiguous`, `enclosing_provision`, `subdivision_not_found`, `not_found`, or `unparsed`. A repealed, transferred, or omitted section resolves to its placeholder, with `pointsTo` when OLRC says where to look
- `detail` is `auto` (a provision over 40,000 characters returns an outline of keys to read it by), `outline`, or `full` (one provision per call). Notes are listed, and `notes` returns them in full by number, by topic such as `amendments` or `effectiveDateOfAmendment`, or `"all"`

---

### `uscode_search_sections` <sub>tool</sub>

- `in` is `text` (headings and statutory text, without repealed and other placeholders), `notes` (amendment history, effective dates, earlier wording, uncodified provisions), or `names` (names of laws). Every answer counts the `matches` in all three
- All words must appear. `OR`, `"phrases"`, `-word` or `NOT`, and a trailing `*` on three or more letters are supported. `within` scopes to a title or chapter, and `note_topics` narrows a notes search
- 10 hits by default and up to 500, continued with `offset`. A `names` hit carries the `law` that OLRC credits, which `uscode_find_references` takes. For an old act named later that is the naming law (the Sherman Act gives Pub. L. 94–435), and acronyms that OLRC does not print as names, such as `HIPAA`, are not there

---

### `uscode_browse_titles` <sub>tool</sub>

- With no `unit`, lists every title and appendix with `positiveLaw`, `sectionCount`, and the state of the index. `unit` takes a title, a chapter, or a key, such as `Title 42` or `42 U.S.C. ch. 21`
- Returns the next level down with headings and `status`: 100 rows by default and up to 500, continued with `offset`

---

### `uscode_find_references` <sub>tool</sub>

- `target` is a section or subdivision (`47 U.S.C. § 230`), a law (`Pub. L. 117-228`, `June 6, 1934, ch. 404`), or a section of a law (`Pub. L. 93-112, § 504`). Filter with `in` (`any`, `text`, `notes`, and for laws `source_credit` or `heading`), `within`, and `current_only`
- Each row has `foundIn`, `cites`, and `basis`: `link` for a citation that OLRC linked, `wording` for one read from the words. For a law, `source_credit` means it enacted or amended the section and `heading` means it repealed or moved it. 25 rows by default and up to 1,500
- Covers citations inside the Code only. A citation such as `section 5 of such Act` is not found, and a range matches at its two ends. A title, chapter, court rule, or plan as `target` fails as `target_not_citable`

## Features

Built on [`@cyanheads/mcp-ts-core`](https://github.com/cyanheads/mcp-ts-core): stdio and Streamable HTTP transports, pluggable auth (`none` / `jwt` / `oauth`), swappable storage (`in-memory`, `filesystem`, `Supabase`, `Cloudflare KV/R2/D1`), structured logging with optional OpenTelemetry tracing.

US Code-specific:

- Tool calls are answered from a local SQLite index built from OLRC's USLM XML, so no query is sent to OLRC or another service
- Checks OLRC for a new release point at startup and every 24 hours, and switches to the new index once it is built and has passed its checks
- Citation resolver that handles court rules, appendix acts, reorganization plans, placeholders, and section numbers that Congress used twice
- Until the first index is ready, a call waits up to 25 seconds and then fails as `index_building` with the progress. A build that failed reports `index_unavailable` with its cause

Agent-friendly output:

- Every answer names the publisher, the release point, and what the text is current through, exclusions included. Sections and search hits say whether the title is positive law; where a numbered title is not, its text is prima facie evidence of the law and the Statutes at Large control
- A citation that does not resolve is a result for that item, with `guidance` on what to try, and the other citations in the call are answered
- Nothing is cut to fit a size: a long provision returns an outline, and every list that continues returns `nextOffset`. A `limit` above the cap is reduced to it with a notice

## Getting started

Add it to Claude Code:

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
| Time to the first answer | 81 seconds, measured from an empty directory on a good connection. Most of it is the build |
| Disk | About 670 MB for the index. A first build peaks near 780 MB |
| Memory | About 350 MB at the peak of a build. An idle container used 84 MB |

A call made before the index is ready waits up to 25 seconds, then answers `index_building` with its progress; call again with the same arguments. On a slow connection the download takes longer (about 15 minutes at 1 Mbit/s).

OLRC publishes a new release point every week or two, and the server then downloads and builds again. The old index keeps answering meanwhile, and the two sit side by side, about 1.45 GB of disk, until shortly after the switch. A build starts only with 1 GB free.

The index lives in the user's cache directory, so it survives upgrades and clearing the `npx` cache: `~/Library/Caches/us-code-mcp-server` (macOS), `$XDG_CACHE_HOME` or `~/.cache`, then `us-code-mcp-server` (Linux), or `%LOCALAPPDATA%\us-code-mcp-server\Cache` (Windows, not yet tested). Keep it on a local disk, since it relies on file locks.

## Configuration

Every variable is optional.

| Variable | Description | Default |
|:---|:---|:---|
| `USCODE_INDEX_DIR` | Directory of the index. Processes may share it. Use a local disk, and let no other user write there. | user cache directory |
| `USCODE_REFRESH_HOURS` | Whole hours between checks for a new release point, 0 to 8760. `0` builds a missing index and never checks again. | `24` |
| `USCODE_CLAMP_LIMITS` | `false` rejects a `limit` above a tool's cap instead of reducing it. | `true` |
| `MCP_TRANSPORT_TYPE` | Transport: `stdio` or `http`. | `stdio` |
| `MCP_HTTP_HOST` | HTTP server host. | `127.0.0.1` |
| `MCP_HTTP_PORT` | HTTP server port. | `3010` |
| `MCP_SESSION_MODE` | HTTP session mode: `stateless`, `stateful`, or `auto`. | `auto` |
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
