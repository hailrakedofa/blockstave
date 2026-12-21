# Changelog

## 1.0.0

- Reconcile inclusive completed request intervals; separate uncovered blocks from unique rescanned blocks and failed/pending attempts.
- Inspect the proportional coverage map, locate single-block gaps and select their first backfill jobs.
- Create bounded range plans using a caller-selected block-span cap. Page through huge plans without enumerating their blocks.
- Import plain text and export decimal/hexadecimal JSON or CSV offline. Changes invalidate stale results; invalid input does not produce a partial plan.
- Include a synthetic worked example, its actual exports, deterministic and browser tests, real screenshots, and reproducible dependency-free build.
