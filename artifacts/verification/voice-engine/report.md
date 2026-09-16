# Verification Report: voice-engine

- **Date:** 2026-09-16T09:15:23.114Z
- **Status:** PASS
- **Platform:** linux
- **Run ID:** verify-proof

## Verified Invariants
- [x] **engine-contract-keys**: api-contract.json engines defines liveMac, liveKokoro, browser, neural
- [x] **voice-selection-force-say**: Selected engine under forceSay is macos-say-live: macos-say-live
- [x] **voice-selection-linux**: Selected engine on Linux is macos-say-live (fallback): macos-say-live
- [x] **voice-selection-kokoro**: Selected engine when ready on macOS without forceSay is kokoro-live: kokoro-live

## Execution Output
```
=== Driving Feature: voice-engine (runId: verify-proof) ===
  ✓ [engine-contract-keys] api-contract.json engines defines liveMac, liveKokoro, browser, neural
  ✓ [voice-selection-force-say] Selected engine under forceSay is macos-say-live: macos-say-live
  ✓ [voice-selection-linux] Selected engine on Linux is macos-say-live (fallback): macos-say-live
  ✓ [voice-selection-kokoro] Selected engine when ready on macOS without forceSay is kokoro-live: kokoro-live
```
