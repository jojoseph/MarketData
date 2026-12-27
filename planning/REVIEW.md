# Change Review

Reviewed the working tree against `HEAD` (`6c87ed4`) on 2026-12-27, including tracked changes and untracked application, deployment, documentation, and test files.

## Findings

### Low: Failed chart history requests are not retried while the stream stays connected

`loadHistory(ticker)` adds the ticker to `historyRequested` before making the request. If the request fails, the ticker stays in the set, so later price events skip another request. Its chart then has only live points until the SSE connection reconnects and `loadAllHistory()` clears the set. A transient API or network failure can leave history incomplete for the rest of a connected session.

**Location:** [frontend/src/lib/priceStore.ts](../frontend/src/lib/priceStore.ts#L96-L107)

**Suggested fix:** Remove the ticker from `historyRequested` in the catch path, or schedule a bounded retry.

## Review notes

No tests were run as part of this review.
