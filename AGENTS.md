# Team Builder

Team Builder combines a Lua addon for World of Warcraft Retail with an Electron overlay for Windows 11 x64 and macOS on Apple silicon. Its primary workflow is evaluating applicants to the user's listed Mythic+ group using Raider.IO scores and runs, plus dungeon-specific parses from Warcraft Logs when configured. See [README.md](README.md) for installation, updates, and release instructions.

## Repository map

| Location | Responsibility |
| --- | --- |
| `addon/TeamBuilder/` | WoW addon and TOC. Reads Group Finder data, handles `/tb` commands, and sends snapshots through screenshots. |
| `src/watcher.js`, `src/message.js`, `src/tracker.js` | Watch the WoW Screenshots folder, decode and parse snapshots, and track the current applicant list. |
| `src/main.js`, `src/preload.js`, `src/ui/` | Electron main process, IPC exposed through `window.api`, and the HTML/CSS/JavaScript overlay. |
| `src/lookup.js`, `src/rank.js` | Raider.IO and Warcraft Logs requests, caching, and applicant ranking and filtering. |
| `src/own.js`, `src/record.js`, `src/together.js`, `src/teams.js` | Persisted lookup data, run history, past teammates, and team composition summaries. |
| `src/update.js`, `scripts/`, `.github/workflows/windows.yml` | Signed app updates, packaging and release scripts, and Windows release smoke tests. |

## Development and verification

- Use Node.js 24 and npm. Run `npm ci` from the repository root, then `npm start`. Quit any packaged copy first because the app allows one instance.
- Run `npm test` for the full suite. To verify the Lua-to-JavaScript protocol without the game, run `node --test test/addon.test.js test/message.test.js`. The addon test executes the Lua code in Fengari against a WoW stub.
- `test/first-start.test.js` launches Electron, so it needs an environment that can open a desktop app. If Electron fails to launch, report the environment error and run the relevant tests that do not require Electron.
- For a live check, install the checkout's addon into `World of Warcraft/_retail_/Interface/AddOns/TeamBuilder`, restart WoW, and run `/tb test`. It sends sample applicants without querying Raider.IO or Warcraft Logs. List a real key to verify applicant updates.

## Changes that span components

- Treat the screenshot format as a contract between `addon/TeamBuilder/TeamBuilder.lua` and `src/message.js`. The frame starts with `GLA1`, a payload length, and an Adler-32 checksum, followed by tab-separated text records. Verify encoder and decoder together when changing fields or layout, including non-ASCII names and screenshot scaling.
- The watcher waits for WoW to finish writing an image and deletes it only after the Team Builder frame decodes successfully. Preserve ordinary WoW screenshots and handle partial or stale applicant data. WoW can hide some applicants from the addon, and the overlay reports that the list may be incomplete.
- Keep renderer IPC scoped to the methods exposed by `src/preload.js`. Settings and encrypted Warcraft Logs credentials live under Electron's `userData` directory. Preserve the internal `productName` of `Group Lookup` so existing settings and keychain access continue to work.
- Keep Raider.IO data available without Warcraft Logs credentials. When changing Warcraft Logs lookups, preserve caching and the behavior that loads the listed dungeon first and fetches other dungeon parses on demand.
- The app compares the bundled addon with the copy in WoW and offers to install or replace it. `package.json` tracks the app version used for releases. `TeamBuilder.toc` carries the addon's version and WoW interface version.

## Packaging and updates

- Run `npm run build:mac` or `npm run build:mac -- share` on macOS. The Windows x64 packaging script also runs on macOS and uses NSIS (`makensis`). Build outputs go to `dist/`.
- In-app updates come from GitHub's latest release. They require a signed `update.json` and a matching Electron version. An Electron version change sends users to the release page for a full download. A successful in-app update also refreshes the addon if it is installed.
- Keep the private update signing key out of Git. `npm run release` publishes a prerelease and starts the Windows workflow. The workflow installs the selected prerelease, and its in-app update check uses the release currently marked **Latest**.
