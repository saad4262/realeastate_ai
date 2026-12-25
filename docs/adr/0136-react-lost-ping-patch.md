# 0136: Patch Next 15.5.28's bundled React for the lost-ping navigation stall

**Status:** accepted 2026-12-25 (the user: "stall ki asal wajah dhoondh kar fix karo").

- **Symptom.** On the Communication Centre, a click that only changes the query (`?c=`, `?f=`, `?q=`, a reply's refresh) waited
  50–60 s on DEV: the RSC response was complete in 3–5 s, the old screen stayed, and the new one appeared only when an
  unrelated state update (the bell's or automations' 60 s poll) committed.
- **Cause (traced in the browser, in React's own code).** React 19.2 Flight outlines a large page's rows as lazy chunks. A chunk
  that references a chunk still initializing is `blocked`, so `readChunk` throws it; React marks the render
  RootSuspendedWithDelay and calls `attachPingListener`, whose `.then` initializes the chunk and pings **synchronously, inside
  the render**. `pingSuspendedRoot` cannot restart the stack in the render phase, and in that branch it also did not record
  the lane in `workInProgressRootPingedLanes`; `markRootSuspended` then cleared `root.pingedLanes`. The ping was lost and the
  resolved thenable never pings again.
- **Fix.** React already fixed it (19.3 canary, shipped in Next 16.5.3): in the render phase the ping is recorded,
  `? prepareFreshStack(root, 0) : (workInProgressRootPingedLanes |= pingedLanes)`. Next 15.5.31 (the last 15.x) still bundles
  the old React, so `patches/next@15.5.28.patch` (pnpm `patchedDependencies`) applies that one ternary to every bundled
  react-dom build (stable and experimental; production, development, profiling). Both apps get it.
- **Upgrade.** Moving to Next 16 makes the patch unnecessary; pnpm refuses to install if the patch no longer applies, so a
  version bump cannot drop it silently. Delete the patch with that upgrade.
- **Guard.** `communication-centre.spec.ts` gives a conversation switch, a sent reply and a folder change 20 s (`CLICK_MS`);
  it failed on the unpatched build (folder change, 20 s) and passes on the patched one.
