# DEV agent toolchain — operating contract

Scope: WineShopPOS development only. This is not a production dependency or an authorization to deploy an AI service.

## Verified baseline (2026-12-24)

| Tool | Observed version/revision | Evidence |
| --- | --- | --- |
| Codex CLI | 0.180.0 | run 51434086469 |
| Ponytail | 5.4.0 | run 51434086469 |
| Agent Skills | 0.6.21 | run 51434086469 |
| Graphify | 0.9.132 | run 51434086469 |
| OmniRoute | 3.8.55 | run 51434086469 |
| Superpowers | 522986dabe61efd8bee711a6ffe30df679cf6195 | run 51436417454 |
| AutoSearch | 2026.4.26.2 | run 51436417454 |
| CrewAI | 1.15.54 | run 51436417454 |

Evidence: https://github.com/saifsiddiqui59/WineShopPOS/actions/runs/51434086469 and https://github.com/saifsiddiqui59/WineShopPOS/actions/runs/51436417454. The Graphify baseline contains 2,721 nodes, 7,828 edges, and 107 communities. CrewAI passed a deterministic flow without an LLM. AutoSearch doctor executed successfully; this is not proof that every channel is available.

## Development workflow

1. Read AGENTS.md and the current version documentation before any changes.
2. Use the code-only Graphify report for navigation and potential duplicate-feature discovery; confirm conclusions against current source. Refresh it for the exact revision when needed, not on a schedule.
3. Apply Ponytail to keep the change small and reuse existing services, routes and components. Use Superpowers for investigation, test design and debugging; use Agent Skills as complementary guidance, not a duplicate review gate.
4. Use AutoSearch only for public technical references; never transmit POS source, customer data, secrets, invoices or shop identifiers to external search services.
5. Verify with the project's existing deterministic tests. Use CrewAI only if a demonstrable multi-step orchestration need exists; the smoke test is not evidence that autonomous agents are needed in billing.
6. OmniRoute is a candidate for DEV provider routing. Keep current provider integration intact until a separate test demonstrates compatibility, latency, failure handling, and tenant isolation. No paid fallback, external server, or model calls without explicit authorization.

## Running and persistence

GitHub hosted runners are ephemeral. The tracked workflows are the reusable installation recipe; a passing job does not install the tools into a future ChatGPT conversation, local PC, or live Luna runtime. Run them only on demand from a non-main branch. The graph is private repository evidence with short retention; never publish it. No schedules or automatic production deployments.

Known limitations: actual agent-session compliance, real AutoSearch queries, live CrewAI model calls and live OmniRoute provider routing are unverified. Dependency versions in evidence are observed, not a complete supply-chain lock; review and pin upstream revisions and dependencies before granting these tools credentials or production access.

## Mobile request execution (owner instruction, 2026-12-24)

For each substantive mobile development batch, use a `mobile-dev/<task>` branch and a PR targeting `dev`. The Mobile DEV toolchain workflow runs on PR creation/update and on demand from dev; no recurring schedule, production deployment, credential access or paid inference. Review graph, tool installation, and deterministic qualification outcomes on the exact PR revision, plus feature-specific tests. Avoid repeated installs merely to answer status questions or documentation-only clarification. Package versions are pinned to observed working versions where available; Ponytail and Agent Skills marketplace repos still follow upstream and require review before credentialed use. Graph artifacts are not uploaded by this workflow. A smoke pass is not proof of actual coding-agent prompt compliance or live provider inference. If workflow dispatch is not exposed in the connector, open the task PR or use Actions → Mobile DEV toolchain → Run workflow on dev (when available).


## Owner-requested current-state audit (2026-12-25)

- DEV source head before audit: `363f45e3f7d0dcf5f5005e58e1edebc4a3cdf14d` (mobile toolchain #130 merged). Candidate #131 head before this evidence-only update: `c3d4a305f9d310a3c5005bd94e570c88b7280ce9`.
- Candidate qualification run 51608691957: all three jobs passed; Graphify 2,725 nodes / 7,842 edges / 104 communities; CrewAI 42 + 28 + 8 = 78 deterministic tests passed; loopback router fixture and isolated OmniRoute auth/catalog/key creation passed. No real provider inference or agent coding session verified.
- Candidate PR checks run 51608691991: 71/71 offline tests and DEV compile passed; isolation run 51608691982 passed. These test sets overlap, not independent cumulative coverage.
- Last identified hosted release 51464635704: 124 + 14 unit tests and 49 browser tests passed. Release commit `86003533d9d0cef6c9e421d6fbc660f3ad7b2a6d` predates #129 and #131, so latest hosted acceptance remains open. PR #126 is a draft with merge conflict; real provider authorization and shop binding remain unverified. No PROD promotion, real business mutations or live inference authorized by this audit.
- Explicit owner request to run the toolchain again: this evidence-only update on the existing candidate PR triggers the full mobile qualification. No runtime changes, duplicate feature PR, deployment, scheduled jobs or additional providers.
