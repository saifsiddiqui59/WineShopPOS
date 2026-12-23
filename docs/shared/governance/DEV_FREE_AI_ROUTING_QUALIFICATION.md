# DEV free AI routing qualification — 2026-12-24

No new subscription, cloud resource, provider credential or paid inference authorized. Do not send live shop/customer data to any newly evaluated provider. Existing billing routes remain intact.

## Current evidence and candidates

OmniRoute's README headline (~11.8B monthly tokens) is theoretical catalog-wide capacity, not a grant. Its current audited guide (release/v3.8.56) estimates ~135M recurring quantified tokens/month across eligible accounts, ~266M first month including signup grants, excluding uncapped paths. These are estimates, not project entitlement.
Sources:
- https://github.com/cheaper-inference/OmniRoute
- https://github.com/cheaper-inference/OmniRoute/blob/release/v3.8.56/docs/getting-started/FREE-TIERS-GUIDE.md

| Provider | Assessment | DEV policy |
|---|---|---|
| Groq | Existing code; catalog recurring estimate ~24M across model caps; actual account quota not verified | Preserve existing route; no paid fallback |
| Cloudflare | Existing code; catalog estimate ~23M equivalent tokens, actual quota measured in neurons | Preserve existing opt-in; verify account billing before use |
| OpenRouter Free | Existing free model restrictions; request-limited shared pool | Preserve explicit zero-price and privacy constraints |
| FreeLLMAPI | Source has an opt-in adapter; actual key, base URL, model and availability unverified | Disabled for new routing until verified; no assumption of configuration |
| Gemini | Existing vision implementation; model/project-specific free quota and key status unverified | Leave CCTV work separate |
| AI Horde | Anonymous OpenAI-compatible text endpoint; volunteer workers and variable capacity | Synthetic non-sensitive experiments only; no billing data |
| Pollinations | Current official API docs require eligible positive balance and credentials for generation; do not rely on stale keyless catalog entry | Hold until free balance/terms verified |
| GitHub Models | Evaluation quota; requires eligible GitHub account/credentials | Synthetic evaluation only, not production dependency |
| Hugging Face | Limited free credits; credentials required | Optional evaluation only |
| Cerebras/LongCat/Vertex credits | One-time grants, billing/payment method or verification may apply | Do not activate |
| Kiro and other ToS-avoid or web-session routes | Provider policy risk | Exclude |

Provider references:
- https://oai.aihorde.net/docs
- https://www.aihorde.net/privacy/
- https://enter.pollinations.ai/help
- https://gen.pollinations.ai/docs

## Admission gates

1. Verify published terms, commercial use, privacy, model license and quota at the upstream provider, not just catalog metadata.
2. Use explicit model IDs, no unrestricted automatic routing or paid fallback. Do not evade account quotas or use session cookies from consumer subscriptions.
3. Test only synthetic content initially, with short bounded requests, strict timeouts and no customer or business data.
4. Require valid structured draft responses and tool behavior, predictable failure handling, isolated credentials, and acceptable latency before considering runtime integration.
5. When free capacity is exhausted, fail closed; keep manual billing available. Do not deploy a persistent gateway until hosting, security, and cost are approved.

## Local authentication

PR #123 qualification previously passed the Luna HTTP fixture and CrewAI project tests. The OmniRoute model catalog returned HTTP 401 because the probe omitted authentication. The corrected workflow uses fresh random local secrets, verifies unauthenticated denial, logs in through the documented dashboard route, lists models with the session and creates a temporary local API key. No upstream calls or real provider keys are needed. A successful catalog test is not proof of live provider routing.


## Scope and continuation backlog (2026-12-24)

- Complete: seven pinned tool installations (Ponytail, OmniRoute, Graphify, Agent Skills, Superpowers, AutoSearch, CrewAI), merged via PR #122 into DEV. Runner installations are temporary, not persistent services. Graphify analyzed 2,721 nodes and 7,828 edges. CrewAI executes deterministic existing POS regression tests; no agent LLM invoked.
- Complete: OmniRoute local startup, unauthorized denial, authenticated catalog and temporary key creation; GitHub Actions run 51453378277 succeeded. Luna compatibility is verified with a synthetic OpenAI-compatible fixture, not live OmniRoute inference.
- P1: verify existing DEV provider configuration using secret-presence flags and account quota metadata only; never reveal credential values. FreeLLMAPI support exists but connectivity is unverified. Do not copy PROD secrets.
- P1: qualify explicit high-quality free model IDs, structured output, latency and free-only fallback. Preserve existing router and local billing until the optional gateway proves incremental benefit. No arbitrary auto model or paid fallback. Persistent hosting requires separate cost/security review; no new hosting authorized.
- P1: verify per-shop usage accounting, local multilingual voice matching and correction before expanding scope. Target 95% local resolution is an engineering goal, not measured accuracy. Use existing tests and avoid duplicate features. Billing remains available without AI.
- P2 / deferred by user: additional free provider registration and quota expansion. Do not solicit or create new accounts now. Revisit only when measured capacity warrants it.
- Out of current scope: CCTV billing; preserve existing source, exclude camera token costs from capacity planning. No PROD changes.

Planning scenario: 150 bills/day, 30 days, 85% locally handled, one 1,500-token LLM request per unresolved bill, 10 other 2,500-token requests/day => 1.7625M text tokens/shop/month. With 30% reserve, 16.7M/28.7M/135M hypothetical shared pools support 6/11/53 shops respectively. These are arithmetic scenarios, not verified provider quotas or production measurements. Speech recognition costs and per-minute/day caps are separate constraints.
