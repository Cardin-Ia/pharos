# Token totals, worked out by hand

The sample logs in `tests/fixtures/home` and `tests/fixtures/extra` were made for this check. Every step below was done on paper from the rows in those files and the prices in `src/core/tokens/pricing.ts`. `tests/tokens.test.ts` then asks the code for the same numbers.

Prices are dollars per million tokens.

## Claude

| Reply | Model | Working | Value |
|---|---|---|---|
| msg_A | claude-opus-5-6 | 1,000 in × $4 + 500 out × $20 + 20,000 read × $0.20 + 4,000 five-minute write × $5 + 2,000 one-hour write × $8 | 0.004 + 0.010 + 0.004 + 0.020 + 0.016 = **$0.05400** |
| msg_B | claude-haiku-5-5, prompt of 110,000 so the over-100K price applies | 50,000 in × $0.50 + 1,000 out × $2.50 + 60,000 read × $0.05 | 0.025 + 0.0025 + 0.003 = **$0.03050** |
| msg_E | claude-sonnet-4-5 | 2,000 in × $3 + 1,000 out × $15 + 1,000 five-minute write × $3.75 | 0.006 + 0.015 + 0.00375 = **$0.02475** |
| msg_D | claude-nova-9, not in the price table | 100 in + 50 out | **No price.** 150 tokens are flagged |

Claude total: **$0.10925**, plus 150 tokens with no price.

What the files do to try to trip it up:

- msg_A is written four times: once half finished with 120 output tokens, twice finished in the same file, and once more in a second session file that resumed the first. It counts once, with 500 output tokens.
- msg_B sits in a subagent file inside a session folder.
- msg_X is a made-up `<synthetic>` row with no usage. It does not count.

## Codex

Codex reports input with cached and written tokens inside it, so those are taken out first.

| Reply | Model | Working | Value |
|---|---|---|---|
| thread-1, first | gpt-5.3-codex | 10,000 in, 4,000 of it cached: 6,000 × $1.75 + 800 out × $14 + 4,000 × $0.175 | 0.0105 + 0.0112 + 0.0007 = **$0.02240** |
| thread-1, second | gpt-5.3-codex | 12,000 in, 10,000 of it cached: 2,000 × $1.75 + 200 out × $14 + 10,000 × $0.175 | 0.0035 + 0.0028 + 0.00175 = **$0.00805** |
| thread-2, first | gpt-6.2-sol | 5,000 in, 1,000 cached, 2,000 written: 2,000 × $2 + 300 out × $10 + 1,000 × $0.10 + 2,000 × $2.50 | 0.004 + 0.003 + 0.0001 + 0.005 = **$0.01210** |
| thread-2, second | gpt-6.2-sol, prompt of 300,000 so the over-272K price applies | 50,000 × $4 + 1,000 out × $15 + 250,000 × $0.20 | 0.200 + 0.015 + 0.050 = **$0.26500** |

Codex total: **$0.30755**

What the files do to try to trip it up:

- thread-1 repeats each count, and the whole file is there again under `archived_sessions`.
- thread-2 is compressed (`.jsonl.zst`) and reports each reply twice, once in the newer `token_usage_record` row and once in the older `token_count` row.

## Gemini CLI

The two Flash replies each have 10,000 prompt tokens including 4,000 cached, plus 1,000 tool tokens. Fresh input is 10,000 − 4,000 + 1,000 = 7,000. The 800 candidates and 200 thoughts cost the same per token. The local day selects the price.

| Reply | Model | Working | Value |
|---|---|---|---|
| first, Dec 31 | gemini-3.8-flash | 7,000 in × $0.75 + 1,000 out × $3.75 + 4,000 read × $0.075 | 0.00525 + 0.00375 + 0.00030 = **$0.00930** |
| second, Jan 1 | gemini-3.8-flash | 7,000 in × $1.50 + 1,000 out × $7.50 + 4,000 read × $0.15 | 0.01050 + 0.00750 + 0.00060 = **$0.01860** |
| third, sub-agent | gemini-3.1-pro-preview | 200,000 prompt + 1,000 tool crosses 200K. 51,000 in × $4 + (1,500 candidates + 500 thoughts) × $18 + 150,000 read × $0.40 | 0.204 + 0.036 + 0.060 = **$0.30000** |

Gemini total is **227,000 tokens and $0.32790**. The 900 thoughts are already in output.

- The old JSON and resumed JSONL share the first message. Its last copy wins even when smaller. The rewind leaves the bill intact.
- The second message comes from a legacy `$set.messages` checkpoint. A later `$patch.removeIds` removes it from the visible history. We still count it. Patches edit content and tool results, and metadata has no separate billable token record. See `chatRecordingService.ts:300–315, 359–386, 478–499, 1177–1191`.
- The sub-agent file ends halfway through another row. The complete message counts and the importer reports one broken row.

The estimates use the standard text rates supplied for [Gemini](https://aistudio.google.com/docs/pricing). Some models charge more for audio and the logs do not identify audio tokens. The logs also omit hourly storage for explicit caches and Gemini 4 cache write counts, which Google starts charging for on 2027-01-12. A plain Gemini key cannot retrieve past use.

## Grok Build

Only the model rows inside each turn count. Fresh input excludes cache reads and writes. Complete xAI charges take priority over the [standard rates](https://docs.grok.com/developers/pricing), unless a custom price is set.

| Turn | Model | Working | Value |
|---|---|---|---|
| 1, two calls | grok-4.7 | 10,000 prompt − 5,000 read − 1,000 written = 4,000 fresh. The 600 output include 300 reasoning. | 1,230,000,000 ticks ÷ 10¹⁰ = **$0.12300** |
| 1, folded child | grok-4.3 | 1,000 in × $1.25 + 200 out × $2.50 + 1,000 read × $0.20 | 0.00125 + 0.00050 + 0.00020 = **$0.00195** |
| 2, three calls | grok-4.7 | Partial charge. 80,000 in × $2 + 20,000 written × $2 + 1,000 out × $6 + 200,000 read × $0.50 | 0.160 + 0.040 + 0.006 + 0.100 = **$0.30600** |

Grok total is **313,800 tokens and $0.43095**. Of that, xAI reported $0.12300 and the estimate accounts for $0.30795. The fork repeats turn 1. The cut-off JSON file is rejected as a whole.

- Grok treats reasoning as part of output (`xai-grok-shell/src/session/signals.rs:851–853`). Responses and Chat Completions copy that detail. Messages records zero separate reasoning tokens.
- Forks and resumes change the session ID and may trim history (`session/storage/jsonl/copy.rs:384–409, 698–720`). They preserve turn numbers, the full end timestamp and the per-model counts. The importer compares those fields across files. There is no unique turn ID, so two independent turns identical in all those fields cannot be distinguished.
- **Include the Grok summaries when importing multiple sessions.** Child sessions write their own usage and also feed the parent ledger. The importer excludes sessions marked `subagent`, `subagent_fork` or `subagent_resume` in `summary.json`, or identified by the parent's `subagents/*/meta.json`. With only bare usage files, a child can be counted twice. The importer reports how many Grok sessions lack this metadata in `unverifiedGrokSessions`. See `session/persistence.rs:1383–1387, 2596–2618, 2984–3019` and `xai-chat-state/src/usage.rs:133–142`.
- A turn can combine several prompts. With missing, partial or incomplete charges the estimate uses the standard rate, including for cache writes. A prompt of 200,000 tokens or more may have cost more. Zero ticks mean an unreported charge (`xai-grok-sampling-types/src/conversation.rs:858–863`).
- The source gives no reliable model ID for **Grok 4.7 Fast**. The footer can show that name while the selection remains `auto` (`xai-grok-pager/src/app/acp_handler/tests/models.rs:175–202`). The ledger uses the response model ID or the configured ID (`session/acp_session_impl/sampler_turn.rs:2227–2232`, `xai-chat-state/src/actor/mutations.rs:456–469`). We cannot apply Fast prices from a display name.

## All four providers

| Provider | Fresh input | Output | Read | Written | Tokens | Known dollars |
|---|---:|---:|---:|---:|---:|---:|
| Claude | 53,100 | 2,550 | 80,000 | 7,000 | 142,650 | 0.10925 |
| Codex | 60,000 | 2,300 | 265,000 | 2,000 | 329,300 | 0.30755 |
| Gemini | 65,000 | 4,000 | 158,000 | 0 | 227,000 | 0.32790 |
| Grok | 85,000 | 1,800 | 206,000 | 21,000 | 313,800 | 0.43095 |
| **Total** | **263,100** | **10,650** | **709,000** | **30,000** | **1,012,750** | **1.17565** |

0.10925 + 0.30755 + 0.32790 + 0.43095 = **$1.17565**, plus 150 Claude tokens with no price. These sums include every fixture day, even if the dashboard excludes future dates. The local estimated API value and reported Grok costs are separate from official account reports. Adding an official report to these figures would double count usage.

## Against a real log

The same code was pointed at a log written by a real Codex 0.180.0 run on 2026-12-29. It found 2,750 input and 69 output tokens, 2,819 together. Codex itself printed "tokens used 2,819" for that run.
