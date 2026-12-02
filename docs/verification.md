# Release verification

## Kiroween submission candidate, December 2, 2026

The production build passed type checking and all 108 unit and storage tests passed. All 104 browser scenarios passed in installed Chrome against the production preview, with zero retries. The two new scenarios cover completing from the spirit card on a phone and inside the enlarged room with a repeating task and a burning candle. They check the neighbouring spirit's seat, the farewell and Undo, persistence after refresh, and whether the next occurrence is created exactly once. [Browser scenarios](../e2e/spirit-card.spec.ts)

In the WebKit phone test, a second rapid completion after Undo saved the task but the test missed a short-lived notification. The final check reads the completed Journal entry before reloading. Both focused scenarios passed on Chrome and WebKit 27.2, and five real-clock WebKit touch runs completed and restored the tasks as expected. Firefox 159 also passed the enlarged-room check. The phone checks used simulated touch viewports.

The judging link opens the sample room. The plain app URL opens My room. Browser tests used disposable profiles and separate assistant settings. The desktop and mobile images used in the submission were captured from the running app.

## November 19 prototype

The November 19, 2026 candidate passed all 65 unit and storage tests. Installing the locked dependencies into a clean copy of the committed source and running the build produced the same application bundle, `index-D7Q9dPen.js`. Google Chrome passed all 58 browser scenarios in 73.1 seconds against an isolated production snapshot, with zero retries. The production dependency audit reported zero known advisories.

Firefox 159.0 passed all 57 applicable scenarios in 133.6 seconds. WebKit 27.2 for Windows passed the same 57 in 167.1 seconds. Each engine ran the final bundle with zero retries. One additional Chrome test injects a native touch gesture using the Chrome DevTools Protocol. Screenshots of each theme's wall and window, sampled above the rug and stool, also confirmed distinct artwork in all three engines at desktop and phone viewport sizes.

| Browser coverage | Scenarios | What the tests verify |
| --- | ---: | --- |
| Room lifecycle | 7 | Three and eight tasks, ageing, room-to-ledger selection, independent A/B props, completion, undo, reload, cancellation, backup validation and write failures. |
| Seat allocation | 6 | Future tasks leave chairs available for today's tasks. Actions queued across Singapore midnight use the day the user clicked. Restoring a backup clears old farewell reservations. |
| Mobile farewell and enlarged room | 5 | At 360 × 640, completing a task from the bottom of the ledger shows that spirit in its row. Undo restores the same ID. Reduced motion displays a still portrait. A rejected write produces no farewell. Desktop selection and Escape return focus to the right control. |
| Cross-tab edits and backup size | 4 | Independent fields merge. A same-field conflict keeps the unsaved draft. An old undo cannot reverse a newer action. A 20,001-entry history exports and restores. |
| Demo-room safeguards | 2 | Handwritten tasks default to the personal room on the real Singapore calendar. Replacing a customized demo requires confirmation, including after a refresh. |
| Room customization | 8 | Three visible interiors, six furniture illustrations, touch and keyboard placement, separate personal and demo decor, cancel/reset/save, concurrent work and old/new backups. |
| Focus candle | 5 | The oldest waiting task is suggested, user selection wins, the candle follows a real task, locked writes preserve click time, pause survives reload and only explicit completion changes task status. |
| First task and language | 5 | A new personal task gains a visible spirit. Enter and mobile focus, a failed write, an incoming task in another tab and the saved language preference are exercised. |
| Journal and large lists | 4 | A 20,001-entry archive and a 20,001-task active list render at most 30 rows at once. Search, restoration at a page boundary and room-to-ledger navigation find the right task. |
| Spirit portraits | 4 | All eight portraits keep their objects across the room, field notes, reduced-motion farewell and phone task row. The neighbouring spirit keeps its identity. |
| Interrupted saves | 8 | Status changes, new tasks and edits survive an immediate reload during real database writes. Cross-room destinations, duplicate requests, newer edits, stale undo, rejected writes and a browser refusing tab storage are covered. |

The unit suites cover room atmosphere (2), calendar and backups (7), storage and task identity (6), display seats (20), edit/undo conflicts (8), portable decor (10), focus timing (5), interrupted status changes (4) and recoverable task forms (3).

In the recorded Chrome production run, opening a 20,001-entry journal took 27 ms from the click to the second animation frame. This is a single local measurement. The test also checks that 30 rows are mounted and that a search can find and restore the oldest entry.

## Visual checks

- [Three current tasks in the room](media/living-room.png)
- [Eight tasks planned for today](media/eight-fresh.png)
- [The same eight spirits with a backlog](media/eight-lingering.png)
- [A lit candle in the star observatory](media/focus-room.png)
- [Production mobile farewell](media/mobile-farewell.png). The Chinese screenshot shows the photo-backup spirit with its keys, seven remaining tasks and the Undo button. Undo followed by a reload returned the count to eight.

Choose **Eight tasks**, then **Days later** to compare the same work on two dates. Fresh tasks contribute up to nine points. Each open task adds weight at one, three and seven days. The room starts stirring at five points and becomes haunted at twelve. [Atmosphere configuration](../src/weather.ts)

Small-screen checks used browser viewports, including 320, 360 and 390 pixels. The 320-pixel audit covered the demo, decor editor, first-task form and filtered journal. A five-person comprehension study and testing on physical phones remain pending.
