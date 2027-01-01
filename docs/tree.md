# us-code-mcp-server - Directory Structure

Generated on: 2027-01-01 06:29:38

```text
us-code-mcp-server/
├── .claude-plugin/
│   └── plugin.json
├── .codex-plugin/
│   ├── mcp.json
│   └── plugin.json
├── .github/
│   ├── ISSUE_TEMPLATE/
│   │   ├── bug_report.yml
│   │   ├── config.yml
│   │   └── feature_request.yml
│   ├── workflows/
│   │   └── codeql.yml
│   ├── CODE_OF_CONDUCT.md
│   ├── CONTRIBUTING.md
│   ├── FUNDING.yml
│   └── SECURITY.md
├── .vscode/
│   ├── extensions.json
│   └── settings.json
├── changelog/
│   ├── 0.1.x/
│   ├── 0.2.x/
│   └── template.md
├── docs/
│   └── design.md
├── framework-skills/
│   ├── add-app-tool/
│   │   └── SKILL.md
│   ├── add-prompt/
│   │   └── SKILL.md
│   ├── add-resource/
│   │   └── SKILL.md
│   ├── add-service/
│   │   └── SKILL.md
│   ├── add-skill/
│   │   └── SKILL.md
│   ├── add-test/
│   │   └── SKILL.md
│   ├── add-tool/
│   │   └── SKILL.md
│   ├── api-auth/
│   │   └── SKILL.md
│   ├── api-canvas/
│   │   └── SKILL.md
│   ├── api-config/
│   │   └── SKILL.md
│   ├── api-context/
│   │   └── SKILL.md
│   ├── api-errors/
│   │   └── SKILL.md
│   ├── api-linter/
│   │   └── SKILL.md
│   ├── api-mirror/
│   │   └── SKILL.md
│   ├── api-services/
│   │   ├── references/
│   │   │   ├── graph.md
│   │   │   ├── llm.md
│   │   │   └── speech.md
│   │   └── SKILL.md
│   ├── api-telemetry/
│   │   └── SKILL.md
│   ├── api-testing/
│   │   └── SKILL.md
│   ├── api-utils/
│   │   ├── references/
│   │   │   ├── formatting.md
│   │   │   ├── parsing.md
│   │   │   └── security.md
│   │   └── SKILL.md
│   ├── api-workers/
│   │   └── SKILL.md
│   ├── code-simplifier/
│   │   └── SKILL.md
│   ├── design-mcp-server/
│   │   └── SKILL.md
│   ├── field-test/
│   │   └── SKILL.md
│   ├── git-wrapup/
│   │   └── SKILL.md
│   ├── maintenance/
│   │   └── SKILL.md
│   ├── orchestrations/
│   │   ├── workflows/
│   │   │   ├── field-test-fix.md
│   │   │   ├── fix-wrapup-release.md
│   │   │   ├── greenfield-build.md
│   │   │   └── maintenance-release.md
│   │   └── SKILL.md
│   ├── polish-docs-meta/
│   │   ├── references/
│   │   │   ├── agent-protocol.md
│   │   │   ├── package-meta.md
│   │   │   ├── readme.md
│   │   │   └── server-json.md
│   │   └── SKILL.md
│   ├── release-and-publish/
│   │   └── SKILL.md
│   ├── release-pr-review/
│   │   └── SKILL.md
│   ├── report-issue-framework/
│   │   └── SKILL.md
│   ├── report-issue-local/
│   │   └── SKILL.md
│   ├── security-pass/
│   │   └── SKILL.md
│   ├── setup/
│   │   └── SKILL.md
│   ├── techniques/
│   │   ├── references/
│   │   │   └── outline-on-overflow.md
│   │   └── SKILL.md
│   └── tool-defs-analysis/
│       └── SKILL.md
├── scripts/
│   ├── build-changelog.ts
│   ├── build.ts
│   ├── check-dependency-specifiers.ts
│   ├── check-docs-sync.ts
│   ├── check-framework-antipatterns.ts
│   ├── check-skill-versions.ts
│   ├── check-skills-sync.ts
│   ├── clean-mcpb.ts
│   ├── clean.ts
│   ├── devcheck.ts
│   ├── install-otel.ts
│   ├── lint-mcp.ts
│   ├── lint-packaging.ts
│   ├── list-skills.ts
│   ├── release-github.ts
│   └── tree.ts
├── skills/
│   └── us-code-guide/
│       └── SKILL.md
├── src/
│   ├── config/
│   │   └── server-config.ts
│   ├── mcp-server/
│   │   └── tools/
│   │       ├── definitions/
│   │       │   ├── browse-titles.tool.ts
│   │       │   ├── find-references.tool.ts
│   │       │   ├── get-section.tool.ts
│   │       │   └── search-sections.tool.ts
│   │       └── shared/
│   │           ├── later-changes.ts
│   │           ├── limits.ts
│   │           ├── named-target.ts
│   │           ├── note-topics.ts
│   │           ├── release.ts
│   │           ├── scope.ts
│   │           └── unit-summary.ts
│   ├── services/
│   │   └── us-code/
│   │       ├── citation/
│   │       │   ├── citation-grammar.ts
│   │       │   ├── citation-lookup.ts
│   │       │   ├── committee-note.ts
│   │       │   ├── court-rules.ts
│   │       │   ├── divide-citation.ts
│   │       │   ├── format-citation.ts
│   │       │   ├── guidance.ts
│   │       │   ├── headed-citation.ts
│   │       │   ├── label-run.ts
│   │       │   ├── list-levels.ts
│   │       │   ├── match-heading.ts
│   │       │   ├── military-code.ts
│   │       │   ├── normalize-citation.ts
│   │       │   ├── parse-article-citation.ts
│   │       │   ├── parse-chapter.ts
│   │       │   ├── parse-citation.ts
│   │       │   ├── parse-code-url.ts
│   │       │   ├── parse-habeas-rule.ts
│   │       │   ├── parse-law-citation.ts
│   │       │   ├── parse-named-law.ts
│   │       │   ├── parse-plan-citation.ts
│   │       │   ├── parse-rule-citation.ts
│   │       │   ├── parsed-citation.ts
│   │       │   ├── plan-section.ts
│   │       │   ├── printed-labels.ts
│   │       │   ├── range-key.ts
│   │       │   ├── read-list.ts
│   │       │   ├── resolve-citation.ts
│   │       │   ├── resolve-rule-set.ts
│   │       │   ├── resolved-citation.ts
│   │       │   ├── revision-source.ts
│   │       │   ├── rule-set-name.ts
│   │       │   ├── scanner.ts
│   │       │   ├── section-number.ts
│   │       │   ├── section-table.ts
│   │       │   ├── select-provision.ts
│   │       │   ├── set-aside.ts
│   │       │   ├── settle-list.ts
│   │       │   ├── source-url.ts
│   │       │   ├── subdivision.ts
│   │       │   ├── unit-address.ts
│   │       │   └── unit-finder.ts
│   │       ├── uslm/
│   │       │   ├── law-links.ts
│   │       │   ├── law-names.ts
│   │       │   ├── law-scope.ts
│   │       │   ├── notes.ts
│   │       │   ├── render-table.ts
│   │       │   ├── render-text.ts
│   │       │   ├── revised-statutes.ts
│   │       │   ├── source-credit.ts
│   │       │   ├── text-citations.ts
│   │       │   ├── text-writer.ts
│   │       │   ├── unit-heading.ts
│   │       │   ├── uslm-node.ts
│   │       │   └── uslm-reader.ts
│   │       ├── build-in-worker.ts
│   │       ├── change-notes.ts
│   │       ├── classification-table.ts
│   │       ├── code-references.ts
│   │       ├── code-search.ts
│   │       ├── compose-text.ts
│   │       ├── condition.ts
│   │       ├── index-build.worker.ts
│   │       ├── index-builder.ts
│   │       ├── index-directory.ts
│   │       ├── index-fault.ts
│   │       ├── index-manager.ts
│   │       ├── index-problem.ts
│   │       ├── index-reader.ts
│   │       ├── index-update.ts
│   │       ├── name-query.ts
│   │       ├── named-laws.ts
│   │       ├── note-reference.ts
│   │       ├── olrc-tables.ts
│   │       ├── popular-names.ts
│   │       ├── provision-headings.ts
│   │       ├── query-syntax.ts
│   │       ├── release-point.ts
│   │       ├── schema.ts
│   │       ├── search-query.ts
│   │       ├── search-snippet.ts
│   │       ├── types.ts
│   │       ├── us-code-index.ts
│   │       ├── watchdog.ts
│   │       ├── word-list.ts
│   │       ├── word-weight.ts
│   │       ├── zip-download.ts
│   │       └── zip-reader.ts
│   └── index.ts
├── tests/
│   ├── config/
│   │   └── server-config.test.ts
│   ├── fixtures/
│   │   ├── citation/
│   │   │   └── code.ts
│   │   ├── olrc/
│   │   │   ├── download-no-link.html
│   │   │   ├── download-no-sentence.html
│   │   │   └── download.html
│   │   └── uslm/
│   │       ├── cited-ranges/
│   │       │   └── usc50-rulemaking.xml
│   │       ├── committee-notes/
│   │       │   └── usc28a-civil-rule-19.xml
│   │       ├── named-units/
│   │       │   ├── usc05-procedure.xml
│   │       │   ├── usc12-secrecy.xml
│   │       │   ├── usc28-tort-claims.xml
│   │       │   ├── usc31-secrecy.xml
│   │       │   ├── usc41-buy-american.xml
│   │       │   └── usc44-paperwork.xml
│   │       ├── unshown-changes/
│   │       │   ├── usc05-analysis.xml
│   │       │   ├── usc11-amounts.xml
│   │       │   ├── usc12-termination.xml
│   │       │   ├── usc15-terms.xml
│   │       │   ├── usc19-assistance.xml
│   │       │   ├── usc21-part.xml
│   │       │   ├── usc26-amounts.xml
│   │       │   ├── usc28-sunset.xml
│   │       │   └── usc50-repeal.xml
│   │       ├── usc01-title-notes.xml
│   │       ├── usc02-list-placeholder.xml
│   │       ├── usc03-signature.xml
│   │       ├── usc05-quoted-labels.xml
│   │       ├── usc05a-acts-without-identifiers.xml
│   │       ├── usc07-table-footnotes.xml
│   │       ├── usc08-repeated-subsections.xml
│   │       ├── usc10-placeholders.xml
│   │       ├── usc11a-bankruptcy-rules.xml
│   │       ├── usc15-names-in-text.xml
│   │       ├── usc16-law-in-heading.xml
│   │       ├── usc18-flush-text.xml
│   │       ├── usc18a-acts-and-rules.xml
│   │       ├── usc21-unquoted-name.xml
│   │       ├── usc25-nested-section.xml
│   │       ├── usc26-bare-citations.xml
│   │       ├── usc28-repeated-section.xml
│   │       ├── usc28a-rules-and-forms.xml
│   │       ├── usc29-spanned-table.xml
│   │       ├── usc37-fraction.xml
│   │       ├── usc42-range-placeholder.xml
│   │       ├── usc47-soft-hyphens.xml
│   │       ├── usc48-repeated-footnote.xml
│   │       ├── usc50-transfer.xml
│   │       ├── usc50a-eliminated.xml
│   │       └── usc54-heading-footnote.xml
│   ├── fuzz/
│   │   ├── citation.fuzz.test.ts
│   │   └── search-query.fuzz.test.ts
│   ├── helpers/
│   │   ├── citation-lookup.ts
│   │   ├── commonmark.ts
│   │   ├── framework-require.ts
│   │   ├── index-build.ts
│   │   ├── index-damage.ts
│   │   ├── index-files.ts
│   │   ├── index-process.ts
│   │   ├── limited-tools.ts
│   │   ├── linked-citations.ts
│   │   ├── loopback-fetch.mjs
│   │   ├── markdown.ts
│   │   ├── olrc.ts
│   │   ├── real-io.ts
│   │   ├── recorded-counters.ts
│   │   ├── search-calls.ts
│   │   ├── served-index.ts
│   │   ├── server-process.ts
│   │   ├── temporary-directory.ts
│   │   ├── text-index.ts
│   │   ├── tool-calls.ts
│   │   ├── typescript-worker.mjs
│   │   ├── uslm-index.ts
│   │   ├── uslm.ts
│   │   ├── work-meter.ts
│   │   ├── written-sections.ts
│   │   └── zip.ts
│   ├── integration/
│   │   ├── index-lifecycle.int.test.ts
│   │   └── server.int.test.ts
│   ├── services/
│   │   └── us-code/
│   │       ├── citation/
│   │       │   ├── chapter-parts.test.ts
│   │       │   ├── citation-batch.test.ts
│   │       │   ├── citation-guidance.test.ts
│   │       │   ├── code-url.test.ts
│   │       │   ├── committee-note.test.ts
│   │       │   ├── format-citation.test.ts
│   │       │   ├── former-title-5-appendix.test.ts
│   │       │   ├── habeas-rules.test.ts
│   │       │   ├── list-levels.test.ts
│   │       │   ├── match-heading.test.ts
│   │       │   ├── parse-citation.test.ts
│   │       │   ├── parse-law-citation.test.ts
│   │       │   ├── parse-named-law.test.ts
│   │       │   ├── printed-labels.test.ts
│   │       │   ├── range-key.test.ts
│   │       │   ├── reorganization-plan.test.ts
│   │       │   ├── resolve-citation.test.ts
│   │       │   ├── reused-number.test.ts
│   │       │   ├── revision-source.test.ts
│   │       │   ├── rule-set-names.test.ts
│   │       │   ├── section-number.test.ts
│   │       │   ├── set-aside.test.ts
│   │       │   └── source-url.test.ts
│   │       ├── uslm/
│   │       │   ├── law-links.test.ts
│   │       │   ├── law-names.test.ts
│   │       │   ├── notes.test.ts
│   │       │   ├── render-table.test.ts
│   │       │   ├── render-text.test.ts
│   │       │   ├── revised-statutes.test.ts
│   │       │   ├── source-credit.test.ts
│   │       │   ├── text-citations.test.ts
│   │       │   ├── unit-heading.test.ts
│   │       │   └── uslm-reader.test.ts
│   │       ├── build-in-worker.test.ts
│   │       ├── change-notes.test.ts
│   │       ├── classification-table.test.ts
│   │       ├── compose-text.test.ts
│   │       ├── index-builder.test.ts
│   │       ├── index-directory.test.ts
│   │       ├── index-fault.test.ts
│   │       ├── index-manager.test.ts
│   │       ├── index-reader.test.ts
│   │       ├── index-update.test.ts
│   │       ├── name-query.test.ts
│   │       ├── named-laws.test.ts
│   │       ├── provision-headings.test.ts
│   │       ├── release-point.test.ts
│   │       ├── search-query.test.ts
│   │       ├── search-snippet.test.ts
│   │       ├── us-code-index.test.ts
│   │       ├── word-list.test.ts
│   │       ├── zip-download.test.ts
│   │       └── zip-reader.test.ts
│   ├── smoke/
│   │   └── definitions.smoke.test.ts
│   └── tools/
│       ├── browse-titles-pages.test.ts
│       ├── browse-titles.tool.test.ts
│       ├── cited-forms.tool.test.ts
│       ├── committee-notes.tool.test.ts
│       ├── find-references-complete.test.ts
│       ├── find-references-names.test.ts
│       ├── find-references-pages.test.ts
│       ├── find-references-ranges.test.ts
│       ├── find-references-scope.test.ts
│       ├── find-references-tables.test.ts
│       ├── find-references.tool.test.ts
│       ├── get-section-changes.test.ts
│       ├── get-section-size.test.ts
│       ├── get-section.tool.test.ts
│       ├── guidance-searches.tool.test.ts
│       ├── index-state.tool.test.ts
│       ├── later-changes.test.ts
│       ├── limits-strict.tool.test.ts
│       ├── limits.tool.test.ts
│       ├── note-topics.test.ts
│       ├── popular-names.test.ts
│       ├── rendering.tool.test.ts
│       ├── search-sections-notices.test.ts
│       ├── search-sections-paging.test.ts
│       ├── search-sections-scope.test.ts
│       └── search-sections.tool.test.ts
├── .dockerignore
├── .env.example
├── .gitattributes
├── .gitignore
├── .mcpbignore
├── AGENTS.md
├── biome.json
├── bun.lock
├── bunfig.toml
├── CHANGELOG.md
├── CLAUDE.md
├── devcheck.config.json
├── Dockerfile
├── LICENSE
├── manifest.json
├── mcp.json
├── package.json
├── plugin.json
├── README.md
├── server.json
├── tsconfig.build.json
├── tsconfig.json
├── tsconfig.scripts.json
└── vitest.config.ts
```

_Note: This tree excludes files and directories matched by .gitignore and default patterns._
