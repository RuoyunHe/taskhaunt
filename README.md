# TaskHaunt

Every unfinished task leaves a little spirit in a lamplit room. One holds an open book. Its neighbour holds a green notebook. Finish the real-world task and its two loose pages settle while the other spirit stays put.

![TaskHaunt's illustrated room and task ledger](docs/media/living-room.png)

## Try it in one minute

1. Open **Demo room**. Select **Review machine learning** in the ledger. Select the notebook spirit on the right side of the desk to find **Organize lecture notes**.
2. Choose **Eight tasks**, then **Days later**. The same eight spirits stay in place. Several older tasks draw cobwebs into the corners.
3. Complete **Review machine learning**. Its two pages fold back, the spirit waves and its corner briefly glows. The notebook spirit stays. Select **Undo** during the farewell or restore the task later through **Journal**.
4. Open **My room** for your own tasks. Add a title, corner and date. An entry planned for a future date starts in **Upcoming** and enters the room when due. The **中文** button switches languages.

The demo and personal room are separate on each device. When adding a task from the demo, **Save to** defaults to **My room** and today's real date. Choose **Demo room** to try editing a sample. Loading another example asks before replacing handwritten demo entries.

Task data lives in IndexedDB in the current browser. **Room backup** exports a portable JSON file. Restoring validates the file, previews the replacement count and writes all entries as one transaction. Clearing browser data removes local entries. The app uses Singapore calendar dates (UTC+8).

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
