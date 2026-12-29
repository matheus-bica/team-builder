# Team Builder

A World of Warcraft Retail addon (Lua) and an Electron app for Windows 11 x64 and macOS on Apple silicon. It shows Raider.IO and Warcraft Logs data of the players who apply to your Mythic+ group, before you accept them.

- [README.md](README.md): what the app does and how the list gets from the game to the app
- [RELEASING.md](RELEASING.md): **follow it for every change**, pull request, version and release

## Where things are

| Location | What it does |
| --- | --- |
| `addon/TeamBuilder/` | Reads the Group Finder, handles `/tb` commands and sends the list |
| `src/gamelog.js` | Follows WoW's `General.log`, the normal way the list arrives |
| `src/watcher.js` | Reads the list from screenshots, only the reserve (`/tb pictures`) |
| `src/message.js`, `src/tracker.js` | Check and read the message, keep the current list |
| `src/main.js`, `src/preload.js`, `src/ui/` | Main process, the methods the window may call, and the window (plain HTML, CSS and JavaScript) |
| `src/lookup.js`, `src/rank.js` | Raider.IO and Warcraft Logs requests with their cache, and the order of applicants |
| `src/own.js`, `src/record.js`, `src/together.js`, `src/teams.js` | Your own characters, run history, past teammates and team statistics |
| `src/update.js`, `src/news.json` | Signed updates, and what changed per version |
| `scripts/`, `.github/workflows/windows.yml` | Builds, release, picture marks and the check on a real Windows |

## Rules

- Start from the newest `main` and check `src/news.json` and the code before building something. It may already exist.
- Run `npm test` after every change. It runs the Lua addon without the game and opens the app once, so it needs a desktop.
- `addon/TeamBuilder/TeamBuilder.lua` and `src/message.js` share one message format. Change and test them together, also with names in other alphabets.
- Keep `productName` as `Group Lookup`. The settings folder and the saved key depend on it.
- Never commit or print keys: the Warcraft Logs client and secret, or `.update-key.pem`.
- The app must work without a Warcraft Logs key. Warcraft Logs requests cost points, so keep the cache and load other dungeons only when asked.
- Never delete a screenshot that does not contain the addon's own pattern.
- The scripts in `src/ui/` share one scope. Do not declare the same `const` name in two files.
- Do not change file permissions. On Windows, or a shared drive: `git config core.fileMode false`.
- Pictures and examples use made-up players only.
- Do not publish a release or merge to `main` unless Matheus asks for it.
