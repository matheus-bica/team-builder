# Team Builder

A World of Warcraft Retail addon (Lua) and an Electron app for Windows 11 x64 and macOS on Apple silicon. It shows Raider.IO and Warcraft Logs data of the players who apply to your Mythic+ group, before you accept them.

This file is for every AI agent and person who works here. `CLAUDE.md` only points to it, so write rules here and nowhere else.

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
- Pictures and examples use made-up players only. Make release pictures with `npm run pictures`, never by hand when the script can do it, and look at them.
- Before you call a change done, go through [Good enough to publish](RELEASING.md#good-enough-to-publish).
- Do not publish a release or merge to `main` unless Matheus asks for it.

## Making a release

Only when Matheus asks for it. Follow this order and do not skip a step. The commands are in [RELEASING.md, part 2](RELEASING.md#part-2-publish).

1. Merge the pull request, get the newest `main` and run `npm ci`.
2. Raise the version in `package.json`: the last number for fixes, the middle one for something new. Changed the addon? Its version in `TeamBuilder.toc` must be higher too.
3. Add the new first entry in `src/news.json`. The Versions page and GitHub both use it.
4. Make the pictures with `npm run pictures -- --mark "<selector of the change>"`, look at both, and move them from `docs/pictures/next/` to `docs/pictures/<version>/`.
5. Check the text with `NOTES=1 npm run -s release`, commit and push.
6. Run `npm run -s release`. It tests, builds Windows, Mac and the addon, uploads a prerelease and starts the Windows check.
7. Wait until the Windows check passes, compare the uploaded files with `dist/`, and open the Mac download once. If something fails, stop, fix it and tell Matheus.
8. Only then make it the latest: `gh release edit vX.Y.Z --prerelease=false --latest`.
9. Check that an installed app finds the update, and tell Matheus what was not tested.

## Decisions already made

Do not undo these in a pull request about something else. If one should change, ask Matheus first.

**What the app is for**
- Simple and light: one window, plain HTML, CSS and JavaScript, no new dependency for a few lines.
- Never silently empty. The app always says what it knows, such as "3 of 5 applicants received" or "logs hidden". Where there is nothing to show, show nothing, not a placeholder.
- Do not ask for what the app can detect. Setting something by hand is only the fallback.
- Mythic+ first. Raid logs are off with one switch, `RAIDS` in `src/main.js`.
- Accepting and declining stays in the game.

**The list**
- The title is the listed dungeon with its icon and the level of your key. − and + show only when WoW does not tell the level.
- One list, no separate areas per role: roles the group still needs come first, then the best parse, worth more above your key and less below. Nobody is marked as "best".
- The role someone applied for decides what is shown first: damage for DPS and tanks, healing for healers.
- A key or parse played in another role than they applied for is framed, with the icon and color of the role they played and "as tank", "as healer" or "as DPS". On both the key and the parse, in the list and in the details. Another spec of the same role is not marked.
- Only keys finished in time count as their best key, in the list and in the details. The parse is the highest one of all their runs at that level, in time and in the same role. Without a log it says "no log at +17", never the parse of a lower key or one over time.
- The order counts that parse only when it is in the role they applied for. Otherwise it counts their log in that role closest to your key, and the tooltip says which.
- People who applied together stay together in one frame, because you accept them as one.
- People who left or were declined stay in gray with the reason for 15 seconds, or until Clear. The addon keeps sending them, so the app remembers who is done. Someone who applies again is back in the list.
- Only applicants are looked up, not your own team, because each lookup costs a point.

**The window**
- It floats above the game by default and keeps its size and place. On Windows, Settings offers a normal window and Hide minimizes it to the taskbar.
- A chosen text size is the start, and stretching the window changes it from there. Smallest window: 1030 × 480.
- Our own icon, the W made by Bruno, the same for the app and the addon. No Blizzard logo or art.
- The in-game icon shows only while your group is listed, or with Show preview in `/tb settings`. It starts unlocked.

**Warcraft Logs points**
- Measured on a free key: 1,000 points an hour, and inside that only 250 for parses and logs. Measure again before adding a request, do not trust the help pages.
- An applicant costs 1 point, for the listed dungeon only. Each other dungeon has a Load button for 1 more. Your own character costs 8, and only when added or refreshed by hand.
- Kicks and deaths are links to the website, because loading them cost too much.
- Everyone uses their own client ID and secret, stored encrypted on their own computer.

**What WoW does not allow**
- Addons cannot use the internet, and saved addon data reaches the disk only at logout or reload. That is why the list goes through the log.
- Addons cannot read the note of an applicant, the title of a listing or the key in someone's bag.
- The app cannot send anything back to the game.

**Updates**
- App and addon are always updated together, with no choice to skip one.
- The Update screen never opens over something the player is reading. Then only the warning shows.

**Lessons from real bugs**
- The top bar drags the window, so Windows ignores clicks on anything drawn over it, and simulated clicks do not show this. Test it with a real mouse.
- Raider.IO can fail on a first start. The app must keep working and try again.
- Do not sign the Mac app you use yourself again: macOS then refuses the saved key.

**Wanted later, not decided yet:** a color-blind mode, a notification for updates, the key level of a friend through LibKeystone, Slim as the default.

Made a new decision with Matheus? Add it here in the same pull request, in one line, and remove the line it replaces.
