# Change Review

Reviewed the working tree against `HEAD` (`0d03b0e`) on 2026-12-27. This includes tracked edits and untracked files. The application is still at the planning/setup stage; no application tests were run.

## Findings

### Medium — README gives contradictory instructions for `MASSIVE_API_KEY`

`README.md` says the key is for real market data, then says it is not used in the first version. The revised plan explicitly says the first version ignores the key and uses the simulator. People setting up the project may expect entering a key to activate real data.

**Fix:** label the key as reserved for a later phase and say it is ignored by the first version, matching `planning/PLAN.md`.

### Medium — Docker volume path overlaps the planned database code

The plan places schema and seed code under `backend/db/`, while the README mounts a volume at `/app/db`. If the backend is copied under `/app`, that mount hides the code directory. The plan already records this as unresolved item A1, but the README repeats the run command without resolving it.

**Fix:** choose a runtime data directory separate from the code directory (for example `/app/data`) and align the README and plan paths.

### Medium — The independent reviewer is enabled but has no active invocation path

`.claude/settings.json` enables the `independent-reviewer` plugin, but `independent-reviewer/hooks/hooks.json` sets `disableAllHooks` to `true`. The agent definition also puts its Codex command inside an HTML comment and says not to review when that command is commented out. As configured, the marketplace description promises a review workflow that does not run.

**Fix:** enable a deliberate invocation path, such as an explicit command, and make the plugin description match that behavior.

### Low — `LICENSE` is empty

The new `LICENSE` file is zero bytes, so it grants no license despite its filename.

**Fix:** add the selected license text or remove the empty file until a license is chosen.

### Low — Empty local settings file is likely accidental

`.claude/setting.local.json` is empty and singular, unlike `.claude/settings.json`. It appears ineffective and may be a filename typo.

**Fix:** remove it or rename and populate it if it is intended to hold local settings.

### Low — Document review command has a malformed instruction

`.claude/commands/doc-review.md` ends with `g with any opertunites to simplify`, which is unclear and misspelled. That weakens the requested review output when the command is used.

**Fix:** replace it with a clear instruction such as “Include any opportunities to simplify.”

## Review notes

The README and plan edits otherwise agree that Massive support is deferred and that chat returns one JSON response. The new backend project metadata and lockfile are consistent with the Python 3.12 pin. The plan still lists unresolved API response shapes and other implementation questions in section 13; those are documented coordination items rather than regressions introduced by this diff.
