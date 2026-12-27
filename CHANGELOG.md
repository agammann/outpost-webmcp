# Changelog

## 1.1.11

- Compare sprints in the guided review and keep keyboard focus on visible controls on mobile.

## 1.1.10

- Moving a finding before another now keeps the intervening findings in their original order.

## 1.1.9

- Show fractional sprint totals and remaining capacity without floating-point noise in the workspace, new activity entries, WebMCP results and capacity errors. Sprint selection and existing saved history are unchanged.

## 1.1.8

- Show an unrated triage score for empty reviews, explain what the score measures and make the fictional example easier to find on small screens.
- Share selection rules between suggested sprints and rebalancing. Apply the same rounding tolerance as saved reviews so fractional estimates that exactly fit are accepted.
- Document the example sprint and rebalance steps, correct browser test counts and include the semver 7.8.6 lockfile update.

## 1.1.7

- Fix horizontal scrolling in sprint results on narrow screens. Check that sprint rows fit at 320, 390 and 1280 pixels.

## 1.1.6

- Explain why findings are in or out of a suggested sprint, including priority, capacity, locks and manual exclusions. Cover removal and narrow screens in the workspace test.

## 1.1.5

- Disable framework ISR for the entry document and apply private mandatory revalidation to its HTML and RSC variants. Shared caches must not retain documents that reference replaceable build assets; browser HTTP storage may retain generic HTML but must revalidate it.
- Add repeated production-Worker GET/HEAD and RSC checks, exact referenced JS/CSS delivery and missing-asset regression coverage. Preserve the native lifecycle and actual local back-forward-cache requirements.
- This reduces future stale-document retention risk after a post-deployment startup stall referenced retired assets. It does not establish the earlier failure's root cause, guarantee atomic platform rollouts or purge previously cached HTML.
- Preserve all browser-local reviews, backups, locks, scoring, capacity rules, fourteen tools and static asset policies. The verified 1.1.4 source release remains immutable.

## 1.1.4

- Publish the current dependencies, hardened source-package verification, CI and checked Worker runtime declarations in a new source delivery; the earlier 1.1.3 archive remains immutable.
- Update Vite from 8.2.4 to 8.3.7 with patched Rolldown for [GHSA-p4f5-76q4-ffq7](https://github.com/vitejs/vite/security/advisories/GHSA-p4f5-76q4-ffq7). The affected condition is a network-exposed development server, separate from the deployed production Worker.
- Align PostCSS to 8.5.33 so the patched bundler and Tailwind adapter share compatible types; retain strict TypeScript checks.
- Derive archive-verifier test paths from the current package version so release verification continues to exercise legitimate and malformed archives after a version change.
- Align installation and recovery references with this release. Preserve the local workspace, backup schema, scoring, human locks, capacity rules and fourteen tools.

## 1.1.3

- Count UTF-8 bytes consistently for imported and exported backups, and explain how to shorten an oversized backup without changing the workspace.
- Keep existing large Unicode browser workspaces readable while rejecting a local save that would fail to reload.

## 1.1.2

- Replace the unbounded brace dependency with a maintained compatibility package that preserves ordinary glob behavior and the upstream license.
- Reject excessive brace, parenthesis and AST-array nesting before stack exhaustion.
- Require dependency audits without accepted advisories and verify the replacement in freshly installed source distributions.

## 1.1.1

- Prepare the bounded browser-local v1 source distribution, MIT metadata and
  frozen-lock installation, upgrade and recovery guidance.
- Apply available source-map-js, tinypool and sharp updates through scoped overrides.
- Package exact committed source with checksums and validate a fresh extracted
  consumer in CI before any main-only publication.
- Keep the favicon redirect relative so the documented local HTTP Worker can
  load its icon without an HTTPS protocol error.
- Preserve existing workspace behavior, tool contracts and version 1 backups.
