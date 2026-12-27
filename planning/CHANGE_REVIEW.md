# Change Review

Reviewed changes since `0d03b0e` (`Add FinAlly project plan and supporting config`), including tracked edits and untracked files.

## Findings

### High — Stop hook will overwrite this review

`.claude/settings.json` runs `codex exec "Review changes since last commit and write results to a file named README.md"` on every Stop event. That targets this file and can replace the review after it is written, including after unrelated replies. The hook also repeatedly launches a full review and may incur avoidable latency and usage.

**Fix:** remove or explicitly gate the Stop hook, or change it to a draft path and make updating `README.md` an explicit action. This output is vulnerable to the currently configured hook on a later Stop event.

### Medium — `.env.example` contradicts the simulator-first plan

The updated README and `planning/PLAN.md` say `MASSIVE_API_KEY` is unused in the first version. The tracked `.env.example` still says that supplying the key enables real market data. Users copying the example get obsolete instructions.

**Fix:** update the comments in `.env.example` to say the key is reserved for the later Massive phase and ignored by the first version.

### Medium — Docker volume path may hide backend database code

`planning/PLAN.md` places schema and seed code in `backend/db/`, while the README's Docker command mounts a volume at `/app/db`. If the backend is copied to `/app`, this mount covers that code directory. The plan has already identified this as an unresolved question (section 13, A1), but the README repeats the launch command without resolving it.

**Fix:** move database code outside the mounted directory, or mount runtime data at a separate path such as `/app/data`, then align the Docker and database path descriptions.

### Low — Empty `LICENSE` does not grant a license

A zero-byte `LICENSE` file is added. It does not state any license terms, despite appearing to be a license file.

**Fix:** add the intended license text or omit the empty file until a license is chosen.

### Low — Empty local settings file appears misspelled

`.claude/setting.local.json` is empty and singular, while the active configuration is `.claude/settings.json`. It appears ineffective or accidental.

**Fix:** remove it or rename and populate it if a separate local settings file was intended.

## Review notes

The plan edits consistently move Massive API support to a later phase and change chat responses from streamed events to one JSON response. The new README accurately labels the app as planned rather than implemented. Several previously identified plan questions remain explicitly open in section 13, including restart price behavior, endpoint response shapes, SSE event granularity, and mock response triggers; these are specification gaps to settle before parallel implementation.

This change set contains documentation and configuration, not application implementation. No tests were run.
