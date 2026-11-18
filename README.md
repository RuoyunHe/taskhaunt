# TaskHaunt

TaskHaunt is a daily task manager for people who remember unfinished work by where they left it. An overdue reading assignment can haunt the writing desk for a week. Finish it and its loose pages settle, while the neighbouring notebook spirit stays exactly where it was.

![TaskHaunt's illustrated room and task ledger](docs/media/living-room.png)

## Try it in one minute

1. Open **Demo room**. Select **Review machine learning** in the ledger. Select the notebook spirit on the right side of the desk to find **Organize lecture notes**.
2. Choose **Eight tasks**, then **Days later**. The same eight spirits stay in place. Several older tasks draw cobwebs into the corners.
3. Select a task, then **Focus for 5 min** in its spirit notes. The candle stays beside that spirit. Pause it or reopen the room. When the real work is done, select **I finished this task**. Its two belongings settle. **Undo** brings it back to the same seat.
4. Open **My room**. Write one thing you want to do today, choose its corner and press Enter. The room brings your new spirit into view. Use **Add a task** to schedule work for another day. **Journal** lets you search finished and cancelled entries and restore an old task. The **中文** button switches languages.

The demo and personal room are separate on each device. When adding a task from the demo, **Save to** defaults to **My room** and today's real date. Choose **Demo room** to try editing a sample. Loading another example asks before replacing handwritten demo entries.

When you return, the spirit notes open on the longest-waiting current task. You can pick any other spirit. A focus candle uses an elapsed-time deadline, so it stays accurate after pausing or reloading the browser. The task stays open until you mark it complete.

![A focus candle beside the oldest letter spirit in the star observatory](docs/media/focus-room.png)

Open **Decorate** on the illustration to choose the lamplit cottage, glasshouse or star observatory. You can change or remove the rug and stool. Drag them across the preview or choose a placement with the keyboard. **Save changes** applies the arrangement to this room. Task spirits keep their usual corners.

Tasks and room decor live in IndexedDB in the current browser. **Room backup** exports them together as a portable JSON file. Restoring validates the file, previews the replacement count and writes the room in one transaction. Older task-only backups preserve your current decor. Clearing browser data removes local entries. The app uses Singapore calendar dates (UTC+8).

## Run locally

Use Node.js 20.18 or later and npm. These commands launch the web app in the checkout.

```sh
npm ci
npm run dev
```

Open the loopback address printed by Vite. Production builds are static and use relative asset paths.

```sh
npm run build
npm run preview
```

## Verify

```sh
npm test
npx playwright install chromium
npx playwright test
```

To use an installed Google Chrome browser for the end-to-end tests, set `TASKHAUNT_BROWSER=chrome`. Each test uses an isolated browser profile. The core examples exercise calendar boundaries, monotonic room atmosphere, transactional storage, slot restoration and backup integrity. The browser tests exercise the twelve acceptance conditions in the original prototype.

To repeat the release check, run `npm run build`, set `TASKHAUNT_PREVIEW=1` in the environment and run `npx playwright test`. Playwright starts Vite's production preview on port 4184 and exercises the built files.

- [Kiro development record](docs/kiro.md)
- [Acceptance evidence and visual calibration](docs/verification.md)
- [Project requirements](.kiro/specs/taskhaunt/requirements.md)

## Implementation

React, TypeScript, Vite, Dexie and layered SVG. Each task owns its stable identity, position and prop elements. Task count, age and the room atmosphere derive from the saved records. A completed task becomes an ephemeral, non-interactive snapshot during its farewell. The snapshot can never write to storage.

The room, character artwork and additional notebook pose were created specifically for TaskHaunt. The MIT license covers the application and original illustrations. Bundled open-source libraries, icons and fonts retain their respective licenses. Copies are in [third-party notices](public/notices/).
