<img src="assets/icon.svg" alt="Team Builder icon" width="96" height="96">

# Team Builder

Team Builder helps you evaluate applicants to your Mythic+ group in World of Warcraft Retail before you invite them. The WoW addon sends the applicant list to an Electron overlay that shows Raider.IO scores, best keys, and, with a Warcraft Logs client, parses and DPS or HPS for the dungeon you listed.

## Install a release

### Windows 11 (64-bit)

- **Installer**. Download and run [Team-Builder-Setup.exe](https://github.com/matheus-bica/team-builder/releases/latest/download/Team-Builder-Setup.exe). If Windows SmartScreen prompts you, choose **More info** and then **Run anyway**.
- **Portable app**. Download [Team-Builder-Windows.zip](https://github.com/matheus-bica/team-builder/releases/latest/download/Team-Builder-Windows.zip), extract the entire archive, and open `Team Builder.exe`.

### macOS (Apple silicon)

1. Download [Team-Builder-Mac.zip](https://github.com/matheus-bica/team-builder/releases/latest/download/Team-Builder-Mac.zip), extract it, and move **Team Builder** to **Applications**.
2. Open the app. If macOS blocks it, use **System Settings → Privacy & Security → Open Anyway**.

### Connect the addon

1. Open Team Builder. If prompted, click **Choose folder** and select your World of Warcraft folder or its `_retail_` subfolder.
2. Click **Install addon** and restart WoW if it was running. For a manual installation, extract [Team-Builder-Addon.zip](https://github.com/matheus-bica/team-builder/releases/latest/download/Team-Builder-Addon.zip) into `World of Warcraft/_retail_/Interface/AddOns/`. The resulting path should be `Interface/AddOns/TeamBuilder/TeamBuilder.toc` inside `_retail_`.
3. In **Settings**, follow the steps under **Warcraft Logs key** to create a free client and save its **Client ID** and **Client secret**. Raider.IO scores and runs are available without these credentials.
4. Keep the app open and list your Mythic+ key in WoW's Group Finder. Use `Ctrl+Shift+L` on Windows or `Cmd+Shift+L` on macOS to show or hide the overlay.

On Windows, Team Builder stays above the game by default. Turn on **Use a normal window** in **Settings** if you prefer to switch between it and other windows. Click the Team Builder icon next to the clock to minimize or restore it.

## Update an installed copy

1. Open Team Builder. The packaged app checks for a new release at startup, when you list a key, and every 15 minutes while it runs. You can also use **Settings → Check for updates**.
2. Open the **Update** screen and click **Update app** or **Update app and addon**. With the same Electron version, Team Builder applies the update, copies the bundled addon over the installed one, and restarts the app. Your settings, saved Warcraft Logs credentials, and characters are kept.
3. If the app opens the [latest release page](https://github.com/matheus-bica/team-builder/releases/latest), this update needs a full download. Quit Team Builder. On Windows, run the new installer over the existing installation or extract the new portable ZIP into a fresh folder. On macOS, replace the app in **Applications**. Open the new version and click **Update addon** if prompted. If you maintain the addon manually, extract the new addon ZIP into the same `Interface/AddOns/` folder and overwrite the files in `TeamBuilder`.
4. Restart WoW if it was running when the addon was updated. The update screen shows what changed. Use **Versions** in Settings to see earlier changes.

## Run locally from source

Use Windows 11 or macOS with Git and Node.js 24 (including npm). WoW Retail is needed to test the live addon connection. The automated tests can run without WoW.

```sh
git clone https://github.com/matheus-bica/team-builder.git
cd team-builder
npm ci
npm start
```

If a packaged copy is already running, quit it before starting the development app. Follow [Connect the addon](#connect-the-addon) to select your WoW installation and install the addon. You can also copy `addon/TeamBuilder` from the checkout into `_retail_/Interface/AddOns/`.

In WoW, log in to a character and run `/tb test` to send three sample applicants without listing a real group. It uses `General.log` by default. If you switched to screenshots with `/tb pictures`, it tests that connection instead. Run the automated tests from the repository root with `npm test`.

After editing the Electron app, quit it and run `npm start` again. After editing the addon, copy it into WoW again or use **Update addon** when prompted, then restart WoW.

### Update a source checkout

Quit the running app. From your local checkout of the repository's default branch, run the following commands.

```sh
git pull --ff-only
npm ci
npm start
```

If the bundled addon changed, click **Update addon** or copy `addon/TeamBuilder` to WoW again, then restart the game.

## Build and publish a release

[RELEASING.md](RELEASING.md) explains how to make a change and publish a new version.

Run the packaging scripts on a Mac. For Apple silicon releases, use an Apple silicon Mac with native Node.js. The Windows build produces x64 artifacts and requires NSIS (`brew install makensis` with Homebrew).

| Command | Output in `dist/` |
| --- | --- |
| `npm run build:mac` | `Team Builder.app` for local use |
| `npm run build:mac -- share` | `Team-Builder-Mac.zip` for distribution |
| `npm run build:windows` | Windows installer, portable Windows ZIP, and standalone addon ZIP |

To publish, authenticate GitHub CLI with `gh auth login` using an account with write access to the repository. Place the existing private update signing key at `.update-key.pem` in the repository root. The key must match the public key bundled in the app. Keep it out of Git.

1. Choose the next app version and update both `package.json` and `package-lock.json`. For example, run `npm version patch --no-git-tag-version` for a patch release. Commit and push the release changes to the default branch before publishing.
2. Add a matching entry to `src/news.json` with the release notes. Add `before.png` and `after.png` under `docs/pictures/<version>/`, or set `"pictures": false` in the entry. Run `npm ci` and then `npm run release`. The release script runs the tests, builds the packages, signs `update.json`, publishes a GitHub prerelease, and starts the **Windows check** workflow.
3. Open **Actions → Windows check** and wait for the run for the new tag to pass. The workflow installs the prerelease on Windows. Its in-app update check uses the release currently marked **Latest**, so verify that the new assets are present before promoting the prerelease.
4. Promote the prerelease with the following command, replacing `vX.Y.Z` with the new tag. The app discovers the new release once GitHub marks it **Latest**.

   ```sh
   gh release edit vX.Y.Z --prerelease=false --latest
   ```

## How it works

1. List your key in the Group Finder, with the app open.
2. When someone applies, the addon passes their name to the app.
3. The app looks them up on Raider.IO and Warcraft Logs and puts them in the list.
4. You accept or decline in the game, as always. The app never does that for you.

### The list

- **Title:** the dungeon you listed and the level of your key, which the app reads from the game. Applicants are compared with that level. For someone else's key WoW does not always tell the level, and then you can set it with `−` and `+`.
- **Order:** roles your group still needs come first, then the best parse on a key close to yours. You can change what counts in Settings.
- **Text size:** stretch the window and everything grows along, for example on a 4K or 8K screen. Choose the size it starts from, up to 400%, at the top of Settings or with Ctrl (Mac: ⌘) and + or −. With 0 it is automatic again. Sizes that do not fit on your screen are not offered.
- **Each row:** score, best key in your dungeon with the time left, parse, and dps or hps. `+`, `++` and `+++` show how many levels the key went up.
- **Marks:** friends, guild members, people who applied together, and players the game marks as leavers.
- **Filters:** show only some roles, classes or specs.
- **No longer applying:** people who left or were declined stay below the list for 15 seconds, with the reason. **Clear** removes them right away.
- **Slim:** shorter rows, to see more people at once.
- **Click an applicant** for all dungeons, their latest runs and links to their logs.

`Ctrl+Shift+L` (`⌘⇧L` on a Mac) shows or hides the window.

### My parses

Your own characters, also with `Ctrl+Shift+Y` (`⌘⇧Y` on a Mac).

- **Keys:** your best key, parses, dps or hps, and how many keys you timed, per dungeon.
- **Team:** the classes, specs and teammates you time keys with. Raider.IO only tells who was in your best and latest runs, so older and lower keys can be missing. Each refresh adds new ones.
- **Keys any to any:** look only at the key levels you choose, in both tabs.

### Warcraft Logs points

Warcraft Logs gives every key a number of points per hour. An applicant costs 1 point for the dungeon you listed, and each other dungeon you load costs 1 more. Refreshing one of your own characters costs 8. Raider.IO is free, and without a Warcraft Logs key the app still shows everything from there.

Players can hide their logs. The app then says so, and shows only what Raider.IO knows.

### How the list gets from the game to the app

A WoW addon cannot use the internet or talk to other programs. So the addon writes the list into a file, and the app reads that file:

```
Group Finder → addon → WoW's log file → app → Raider.IO and Warcraft Logs
```

1. **The addon collects the list** when someone applies, leaves or is invited: names, class, spec, role, item level and score, plus your group, the dungeon and key you listed, and your own character. If you use the Raider.IO addon, it adds the score of each player's main.
2. **It writes the list to the game's log**, `_retail_/Logs/General.log`, with WoW's own `C_Log.LogMessage`. The text is written as hexadecimal numbers (`0-9`, `a-f`), so names in any alphabet arrive intact, and cut into numbered lines of up to 900 characters.
3. **It adds 72 lines of dashes.** WoW keeps its log in memory until there is about 32 KB of it, so these push the list out to the file right away.
4. **The app follows the file** and reads only what is new. It puts the numbered lines together and checks the length and a checksum. A damaged or incomplete list is ignored. The app never changes this file.
5. **The app looks the players up** on Raider.IO and Warcraft Logs, and shows them.

The addon sends at most one list every 2 seconds, and repeats it every minute while your key is listed, so the app knows it is still right. Nothing goes back from the app to the game.

**If the log does not work on your computer,** type `/tb pictures`. The addon then draws the same list as a small black and white pattern in the corner of the screen and takes a screenshot. The app reads the pattern and deletes that screenshot. Your other screenshots are never touched. Type it again to go back to the log.

**Privacy:** player names are only used to look them up on Raider.IO and Warcraft Logs. Your Warcraft Logs key is stored encrypted on your computer.

The code is in [TeamBuilder.lua](addon/TeamBuilder/TeamBuilder.lua) (sends), [gamelog.js](src/gamelog.js) (follows the log), [watcher.js](src/watcher.js) (screenshots) and [message.js](src/message.js) (checks and reads the list).

### Commands in the game

The status icon appears while the addon monitors a listed group. Use `/tb settings` to preview, resize, move or lock it.

`/tb` shows the status and lets you copy names. Use `/tb refresh` to send the list again, `/tb test` to test the connection, `/tb pictures` to switch between the log and screenshots, and `/tb off` or `/tb on` to pause or resume the addon.

Team Builder is unaffiliated with Blizzard, Raider.IO, and Warcraft Logs.
