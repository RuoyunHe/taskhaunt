# Release verification

On November 19, 2026 (Singapore time), the production build completed with TypeScript and Vite. All 40 unit/storage tests passed. All 23 end-to-end tests passed against the built static app in Google Chrome, with no retries. The final end-to-end run took 31.6 seconds. Each scenario used an isolated browser profile.

| Browser coverage | Passed | What was observed |
| --- | ---: | --- |
| Room lifecycle | 7 | Three and eight tasks, ageing, room-to-ledger selection, independent A/B props, completion, undo, reload, cancellation, backup validation and write failures. |
| Seat allocation | 5 | Today's task gets a desk seat when two future tasks were created first. It survives midnight and reload in place. A freed seat admits an overflow task after the undo window. A future completion cannot reserve a visible seat, including across midnight. The old persisted layout is repaired on open. |
| Mobile farewell and enlarged room | 5 | At 360 × 640, completing a task from the bottom of the ledger shows that spirit in its row. Undo restores the same ID. Reduced motion displays a still portrait. A rejected write produces no farewell. Desktop selection and Escape return focus to the right control. |
| Cross-tab edits and backup size | 4 | Independent fields merge. A same-field conflict keeps the unsaved draft. An old undo cannot reverse a newer action. A 20,001-entry history exports and restores. |
| Demo-room safeguards | 2 | Handwritten tasks default to the personal room on the real Singapore calendar. Replacing a customized demo requires confirmation, including after a refresh. |

The unit suites cover room atmosphere (2), calendar and backups (7), storage and task identity (6), display seats (17), and edit/undo conflicts (8).

## Visual checks

- [Three current tasks in the room](media/living-room.png)
- [Eight tasks planned for today](media/eight-fresh.png)
- [The same eight spirits with a backlog](media/eight-lingering.png)
- [Production mobile farewell](media/mobile-farewell.png). The Chinese screenshot shows the photo-backup spirit with its keys, seven remaining tasks and the Undo button. Undo followed by a reload returned the count to eight.

Stage one of the original prototype by choosing **Eight tasks** and alternating with **Days later**. The initial build uses a capped density contribution of nine. Each open task adds lingering weight at one, three and seven days. The room starts stirring at five and becomes haunted at twelve. [Atmosphere configuration](../src/weather.ts)

The recorded mobile checks used Chrome viewport emulation. A five-person comprehension study and hardware compatibility testing are still pending.
