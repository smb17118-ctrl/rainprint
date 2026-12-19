# Verifying a number

Run `npm run check:claims` from a checkout with dependencies installed. The same command runs during `npm run verify`. It needs no network access.

## From a sentence to a measurement

Find the document or source line under `media` or `ui` in the [ledger](claims.json). Look up each named claim under `facts`. For example, the measured peak in the text points to [observations.json](../results/observations.json), at `/storms/1/peaks/0`. This is the May storm and the first sensor. Other entries use the same zero-based JSON Pointer convention. The format field describes the rounding applied before a reader sees a number. Numeric tokens in identifiers and dates are also zero-based.

References beginning with `publications/` resolve to a URL, the access date, a short passage and a statement of scope. The checker extracts the number from the reviewed passage. It does not claim to inspect a remote document for subsequent revisions.

The [interface record](../results/interface.json) is recomputed in memory from project inputs, the frozen tolerances, model outputs and measured interface settings. The checker compares that result to the committed file and resolves every registered field anew. The [source scanner](../scripts/copy.ts) visits TypeScript strings and template literals, including accessibility labels. The exclusions in [claims.ts](../scripts/claims.ts) cover rendering instructions, data-format constants and implementation identifiers. Adding an unregistered number to a visible label fails the check. Each occurrence also has a fingerprint of the surrounding normalized text. A unit or sign change triggers review even if the digits stay the same.

## Numbers that move

A moving marker, a user's budget or a depth at a chosen pixel can take many values. The ledger groups these by the generating series or calculation under `runtime`. The [suite](../results/suite.json) contains checksums for individual storm and design files. The [map tests](../tests/suite.test.ts) decode them, check all sensors at all saved frame times against the model series, account for road offsets and centimetre rounding, and reconcile the summary metrics. The [control tests](../tests/placements.test.ts) regenerate all random placements and enumerate the smaller problem. Trial calculations and diagrams use the corresponding input parameters and model outputs.

The design-storm follow-up has a separate [minute archive](../results/recession.json). The ledger checks the [browser summary](../results/after-rain.json) against a fresh calculation, including the order of the time-integrated benefits. The [independent reader](../data-pipeline/check_after_rain.py) repeats the comparison using only Python’s standard library. The primary reference scores and the validation folds do not use the additional minutes.

## Public and private checks

The public repository contains numeric references and fingerprints for the submission text, along with [the film cue sheet](../results/film.json). The handoff documents remain private. The local release check reads both private texts, checks each occurrence and verifies an exact match between caption script and cue sheet. A public clone can still re-evaluate every registered private claim and check every caption. Only the local workspace can check the private files themselves.

The [README loop record](../results/gallery.json) stores the street click in model metres, the minute, sampling radius, source counts and displayed shares. The [independent replay of the click](../scripts/loop-proof.ts) checks the hash of the path archive, queries that point and compares the rounded shares with the recorded labels. A separate hash binds the record to the reviewed animation. The click selects a spot near the gauge. Use the full sensor tally in [the trace report](TRACE.md) for a query centered on the instrument.

When a film is installed, the checker reconstructs the [player](../scripts/watch.ts) from the verified captions, source labels and cue boundaries. It compares the complete HTML, including the transcript, chapter positions and end time. The numeric content can only come from the same cue sheet used to make the video.

The normal check writes no data or documentation. Negative tests in [claims.test.ts](../tests/claims.test.ts) exercise edits to digits, units, signs, sources and labels. A revised result should be reviewed in context before the corresponding claim and its fingerprint are updated.
