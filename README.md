# TaskHaunt

TaskHaunt is a daily task manager for people who remember unfinished work by where they left it. At the writing desk, an open book is your reading assignment and a notebook is your lecture notes. Finish the reading and its loose pages settle. The notebook spirit keeps its place.

**Try the room in 30 seconds.** Tap the book spirit at the writing desk, read its task, then choose **I finished it**. Watch what happens to the book and its neighbour. **Undo** brings the first spirit back. The demo has its own sample tasks. [Open the interactive demo](https://taskhaunt-lantern-room.bushy-larch-7162.chatgpt.site/?room=demo)

![TaskHaunt's illustrated room and task ledger](docs/media/living-room.png)

## Try it in one minute

1. TaskHaunt opens in **My room**. Write one thing you want to do today, choose its corner and press Enter. The room brings your new spirit into view. Every unfinished task gets its own spirit. Each corner seats twelve, and later arrivals are drawn smaller around the first two. Past twelve, a button under the picture lists the extra spirits so each one can still be selected.
2. Tap the spirit. Its card names the task. If you've done it, choose **I finished it** right there. To start working, choose **Focus for 5 min**. The candle stays beside the spirit, and the browser tab shows the time left. When it burns down, you can light another candle or finish the task. **Open in ledger** takes you to the task's row for editing or rescheduling.
3. Not doing it today? Choose **Tomorrow** in the selected row. The task moves to **Upcoming**, and its spirit keeps its seat and keeps counting the days it has waited. **Open in ledger** on that spirit's card opens its row in Upcoming. Only completing a task puts its spirit to rest. **Repeats** in the task form plans the next visit one day or one week after the day you complete it.
4. To see a lived-in room, choose **Demo** at the top right, or **Open the demo room** in the **Field guide**. Choose **Eight tasks**, then **Days later**. The same eight spirits stay in place, and several older tasks draw cobwebs into the corners. **My room** in the demo notice takes you back.

**Journal** lets you search finished and cancelled entries and restore an old task. The **中文** button switches languages. Keyboard users can press Tab once to reach **Skip to task ledger**.

The demo and personal room are separate on each device. Only an address ending in `?room=demo` opens the demo. Any other address opens My room. When adding a task from the demo, **Save to** defaults to **My room** and today's real date. Choose **Demo room** to try editing a sample. Loading another example asks before replacing handwritten demo entries.

When you return, the spirit notes open on the longest-waiting current task. You can pick any other spirit. A focus candle uses an elapsed-time deadline, so it stays accurate after pausing or reloading the browser. The task stays open until you mark it complete.

![A focus candle beside the oldest letter spirit in the star observatory](docs/media/focus-room.png)

Open **Decorate** on the illustration to choose the lamplit cottage, glasshouse or star observatory. You can change or remove the rug and stool. Drag them across the preview or choose a placement with the keyboard. **Save changes** applies the arrangement to this room. Task spirits keep their usual corners.

To give a task's spirit your own look, open the task with **Add a task** or **Edit** and choose **Upload image** under **Spirit image**. PNG, JPEG, WebP and GIF files up to 15 MB work. TaskHaunt shrinks the picture to 256 pixels and saves it with the task. The image stands in for the spirit in the room, on its card, in the spirit notes and during its farewell. The spirit still greets you, keeps its seat and keeps its two belongings. **Replace image** swaps it, and **Use the default spirit** brings back the corner's costume. Room backups include the image.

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

## Manage My room from Codex or Claude Code

`mcp/server.mjs` is a local MCP server. With it, an assistant such as Codex or Claude Code can list, create, edit, reschedule and complete the same tasks you see in My room. It never touches the demo room.

Your tasks are stored in the browser. The client starts the server, and the server waits for the TaskHaunt page to connect to it at `127.0.0.1:47821`. The page asks you before it allows access. Once you allow it, the assistant can read and modify the tasks in My room, but only while a paired TaskHaunt tab is open.

The assistant works with one My room at a time. Each browser profile has its own My room, so pairing a second profile asks **Switch the assistant to this My room?** before the assistant leaves the first one. Until you agree, every request goes to the room you chose, and none reaches the other. After a switch, the first room's footer says the assistant is using another room and offers **Use this room**, which asks again. If the chosen room is closed while that other room is still open, the assistant says so and tells you to choose **Use this room** there. It never switches by itself. The choice is kept in `~/.taskhaunt/room-47821.json`, so it survives restarting the assistant.

1. Start TaskHaunt with `npm run dev`. It opens at `http://127.0.0.1:5173/`.
2. Add the server to your client, as shown below. Use the absolute path to `mcp/server.mjs` in your checkout. Start the server with `node` directly, not `npm run`, because npm prints to the output the client reads. On Windows, forward slashes work: `D:/code/taskhaunt/mcp/server.mjs`.
3. Run `npm run mcp:pair`, or ask the assistant for TaskHaunt's connection status. Open the link it gives you in the browser where you use TaskHaunt, then choose **Allow**. The footer shows **Assistant connected** and the assistant's latest change. **Disconnect** removes access, and the assistant is told straight away.

**Claude Code**

```sh
claude mcp add --transport stdio taskhaunt -- node /absolute/path/to/taskhaunt/mcp/server.mjs
```

Add `--scope user` to use it in every project. Run `/mcp` in Claude Code to check that it is connected.

**Codex**

```sh
codex mcp add taskhaunt -- node /absolute/path/to/taskhaunt/mcp/server.mjs
```

Or add it to `~/.codex/config.toml`:

```toml
[mcp_servers.taskhaunt]
command = "node"
args = ["/absolute/path/to/taskhaunt/mcp/server.mjs"]
```

Run `/mcp` in Codex to check that it is connected. Both clients can use TaskHaunt at the same time.

**After updating TaskHaunt**, an assistant that was already running keeps the old bridge until it restarts. The footer then says **Assistant bridge is out of date. Restart it, then refresh this page.**, and the page gives the old bridge no work. Restart every assistant that uses TaskHaunt, such as Codex and Claude Code, so each starts the new `mcp/server.mjs`, then refresh the page.

| Tool | What it does |
| --- | --- |
| `list_tasks` | Lists open, current, upcoming, completed or cancelled tasks, with ids. It can search titles. |
| `create_task` | Adds a task with a title, corner (`writing-desk`, `housekeeping`, `window-seat`, `keepsake-chest`), date (`today`, `tomorrow` or `YYYY-MM-DD`) and repeat (`none`, `daily`, `weekly`). |
| `edit_task` | Changes the title, corner, date or repeat. The spirit's image and its waiting days are kept. |
| `reschedule_task` | Moves a task to another day, like **Tomorrow**. A spirit already in the room keeps its seat. |
| `complete_task` | Completes a task and puts its spirit to rest. A repeating task gets its next one. **Journal** can restore it. |
| `connection_status` | Says whether a TaskHaunt page is connected, and gives the pairing link. |

These environment variables adjust the server. For example, to pair with the production preview on port 4173:

```sh
codex mcp add taskhaunt --env TASKHAUNT_URL=http://127.0.0.1:4173/ -- node /absolute/path/to/taskhaunt/mcp/server.mjs
claude mcp add -e TASKHAUNT_URL=http://127.0.0.1:4173/ --transport stdio taskhaunt -- node /absolute/path/to/taskhaunt/mcp/server.mjs
```

In `config.toml`, put them in an `[mcp_servers.taskhaunt.env]` table.

| Variable | Default | Purpose |
| --- | --- | --- |
| `TASKHAUNT_URL` | `http://127.0.0.1:5173/` | Where TaskHaunt runs. The pairing link points here, and this origin may connect. |
| `TASKHAUNT_BRIDGE_PORT` | `47821` | The loopback port the page connects to |
| `TASKHAUNT_ORIGINS` | none | Other origins allowed to connect, comma-separated. Loopback addresses are always allowed. |
| `TASKHAUNT_HOME` | `~/.taskhaunt` | The folder that holds the pairing code and the chosen room |

How access is limited:

- The server listens only on 127.0.0.1. It refuses requests with another Host header, pages from other origins and any request without the pairing code.
- The pairing code is a random 256-bit value created once in `~/.taskhaunt/bridge-token`. The link carries it after `#`, which the browser does not send to any server, and the page removes it from the address bar. Anyone who has the link can ask to pair, so do not share it. To cut off every paired page, delete the file, restart your assistant and pair again.
- Each browser profile sends a random room id with its requests. The server hands requests only to the chosen room's tabs. Another profile can take over only by naming the choice it replaces, which the page does after you agree to switch. A paired tab of another room keeps one request open to the server, which is how the server knows that room is open.
- A tab confirms each request before running it. A request sent to a tab that is closing goes to the room's next tab or fails, so it never runs twice or in another room.
- Changes from the assistant go through the same checks and storage transactions as the app's own buttons.
- Codex and Claude Code send what the tools return to their model service, so tasks the assistant reads do leave this computer.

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
