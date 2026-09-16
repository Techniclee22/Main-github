# Verification Report: window-picker

- **Date:** 2026-09-16T09:15:12.006Z
- **Status:** PASS
- **Platform:** linux
- **Run ID:** verify-proof

## Verified Invariants
- [x] **contract-dom-ids**: picker, pickBtn, pickerList, targetLabel, refreshBtn are in pillDomIds
- [x] **default-pick-selection**: Picks readable window from candidate pool
- [x] **explicit-target-selection**: Selected matching window when explicit focus hint supplied
- [x] **terminal-target-selection**: Selected terminal window when focused by terminal app

## Execution Output
```
=== Driving Feature: window-picker (runId: verify-proof) ===
  ✓ [contract-dom-ids] picker, pickBtn, pickerList, targetLabel, refreshBtn are in pillDomIds
  ✓ [default-pick-selection] Picks readable window from candidate pool
  ✓ [explicit-target-selection] Selected matching window when explicit focus hint supplied
  ✓ [terminal-target-selection] Selected terminal window when focused by terminal app
```
