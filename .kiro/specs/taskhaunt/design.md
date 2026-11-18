# Room design
React and TypeScript render one interactive room and ledger. IndexedDB transactions read the latest room before applying each change. A live query updates open tabs. One record per world keeps changes atomic. The local date, task state and age drive the room presentation. Owned paper, cloth, letters and glints are keyed to the individual task. The shared backdrop responds to the sum of the remaining disturbances.

The first visit opens a clearly marked demo room; personal starts empty. Real data uses the Asia/Singapore date. The demo can load 0, 3 or 8 tasks, or the same 8 with prior-day plans. Snapshot a single settled task for a brief farewell, then discard the visual. Undo cancels the snapshot after a successful save. Secondary room positions are available from the ledger even when all visual spots are occupied.

Verification includes automatic weather invariants, clock boundaries, transaction/restore regressions and browser scenarios for scenario isolation, selection, overflow and rapid undo.
