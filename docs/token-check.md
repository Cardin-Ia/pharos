# Token totals, worked out by hand

The sample logs in `tests/fixtures/home` were made for this check. Every step below was done on paper from the rows in those files and the prices in `src/core/tokens/pricing.ts`. `tests/tokens.test.ts` then asks the code for the same numbers.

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

## Both together

0.10925 + 0.30755 = **$0.41680**, which is what `npm test` checks.

## Against a real log

The same code was pointed at a log written by a real Codex 0.180.0 run on 2026-12-29. It found 2,750 input and 69 output tokens, 2,819 together. Codex itself printed "tokens used 2,819" for that run.
