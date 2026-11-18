# Building TaskHaunt with Kiro

A student has two unfinished tasks at one desk. One spirit holds an open book and the other holds a notebook. When the student finishes the first task, its two pages settle. The notebook spirit must stay at the same seat through the farewell, undo and refresh.

## Calendar and backup regression tests

The team prepared the [requirements](../.kiro/specs/taskhaunt/requirements.md), [design](../.kiro/specs/taskhaunt/design.md) and [steering instructions](../.kiro/steering/product.md) in the Codex workspace. These describe task ownership, Singapore calendar dates, separate demo and personal rooms, and saving before the farewell starts.

In the signed-in Kiro IDE, we asked Kiro to read the requirements and task model and turn the calendar and backup rules into executable tests. Kiro wrote seven cases. One checks that 15:59:59.999 UTC is still today in Singapore and 16:00:00 UTC is already tomorrow. Others keep the same task alive for seven days, reject invalid dates and duplicate backup IDs, and compare the complete saved record after editing, completing, exporting and restoring. [Calendar and backup tests](../tests/kiro-calendar-backup.test.ts)

## Fixing an empty desk with one task due

During review we found a visible contradiction. In an empty room, scheduling two desk tasks for tomorrow and a third for today made the counter say one while the desk showed no spirit. The two future tasks had already claimed the legacy slots that the illustration drew.

We gave Kiro the reproduction and a [visible-seat spec](../.kiro/specs/taskhaunt/visible-seats.md). The assignment asked it to deliver the seating logic and its tests in two new files and keep existing backup data compatible. Kiro produced the [seat projection and persistence helpers](../src/seating.ts) and [seating regression suite](../tests/seating.test.ts). The suite includes the original three-task reproduction, date changes, crowded desks, a switch of area, undo, refresh and existing saved rooms.

The implementation distinguishes a task's stored slot from the seat the user sees today. Each area has two visible seats. Future tasks become eligible when due, occupied seats survive a day change, and a task leaving the room can reserve its place during the undo window. The rest of the team handled integration into storage and the interface. The browser check of the shared desk also looks at the neighbouring spirit's two paper props, which the seating model alone cannot observe. [Browser scenarios](../e2e/room.spec.ts)

## Running both suites on model edits

Kiro produced the original file-edit hook alongside the calendar tests. The IDE reported a validation error for that first configuration. During integration we replaced it with the current workspace hook format and included the seating suite in the command. The configuration selects saves to `src/model.ts` and `src/seating.ts`. [Workspace hook](../.kiro/hooks/check-room-model.json) · [Kiro hook format](https://kiro.dev/docs/hooks/)

We checked the replacement against the standalone hook-file schema bundled with Kiro IDE 1.4.215 and tested the filename matcher against four intended paths and five unrelated paths. Running the configured command separately passed all 24 tests, including 17 seating cases. A live IDE save-triggered execution has yet to be observed for this revision.

During later release testing, we held a browser database write across Singapore midnight. A future task completed before midnight could occupy another task's place after midnight if the write was delayed. The team added three seating tests and corrected the integration to capture when the user acted. The original Kiro seating suite contained 17 cases. The current suite contains 20.

The later room interiors, furniture editor, focus candle, first-task entry, searchable journal and portrait revisions were implemented in the Codex workspace.

## A separate storage fix

Advancing the demo calendar could create a fixture whose synthetic creation timestamp was later than its real edit timestamp. Its exported backup then failed validation. We bounded the creation timestamp to the real save clock, kept the planned date on the simulated calendar and added a storage regression. [Storage tests](../tests/storage.test.ts)
