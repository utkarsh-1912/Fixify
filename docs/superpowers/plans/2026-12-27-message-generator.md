# Message Generator Implementation Plan

**Goal:** build any FIX message, order scenarios and broken test messages from the dictionaries.
**Architecture:** `src/lib/messageEngine.js` (specs, defaults, build, checks) and `src/lib/messageScenarios.js` (scenarios, faults) are pure; the page only draws them.
**Spec:** docs/superpowers/specs/2026-12-27-engines-rebuild-design.md

## Constraints
Keep the workspace layout, custom fields, the four output formats, automatic time and Reset. Lengths and checksums count bytes.

## Review focus
Accented text in a value; a delimiter or "=" typed into a field; market order with a price; a version switch to one without the chosen message; group rows out of step with their counter.

- [x] Task 1: `listMessages(version)`, `getSpec(version, msgType)`, `defaultValues(...)`, `buildMessage(...)`, `checkMessage(...)`. Test: defaults for every message in every version build and pass their own checks.
- [x] Task 2: `SCENARIOS`, `buildScenario(id, options)`, `FAULTS`, `applyFault(message, id)`. Test: every scenario message passes checks, sequence numbers run per side, quantities add up; each fault breaks exactly one thing.
- [x] Task 3: the page: Message, Scenario and Fault views on the new engine. Browser tests for each.
- [x] Task 4: full checks and commit.
