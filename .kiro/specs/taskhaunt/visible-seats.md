# Bug fix: due spirits need a visible seat

In an empty personal room, add two writing-desk tasks planned for tomorrow, then add one planned for today. The counter shows one spirit but the desk has none. Both future entries have claimed the visible slots.

Implement the seating fix, including regression tests, in a new src/seating.ts and tests/seating.test.ts. Export a pure function to project current task records into stable display seats for a given room day. Keep persisted IDs, seeds, backup format and model mutation signatures. Coordinate with the app maintainer on the projection API. The app maintainer wires your implementation into the room, overflow navigation, and farewell snapshots.

Future tasks must not claim active seats. Today's single task must be visible, including for legacy stored tasks. When future tasks arrive they must not displace an already visible neighbour. Completing A and undoing it must keep B in place, including when keys are restored after reload. Only two seats per area are drawn; the full ledger and overflow count stay accurate. Keep original fixture positions. Consider persisting a small room-level display assignment if a pure projection cannot retain all these guarantees.

Run the focused suite. Record any assumptions in the response. Work only in these new files; the rest of the project is being updated separately.
