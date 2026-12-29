# Team Builder

See who applies to your Mythic+ group in World of Warcraft before you accept them: Raider.IO score, best keys, parses and dps or hps in the dungeon you listed, in a small window over the game.

## Install on Windows 11

1. Download [Team-Builder-Setup.exe](https://github.com/matheus-bica/team-builder/releases/latest/download/Team-Builder-Setup.exe).
2. Open it. Windows warns because the app is not signed: choose More info, then Run anyway.
3. Press **Install addon** when the app asks, then restart WoW.
4. In Settings, follow the steps to add your own free Warcraft Logs key.

Rather not install anything? [Team-Builder-Windows.zip](https://github.com/matheus-bica/team-builder/releases/latest/download/Team-Builder-Windows.zip) is the same app in a folder: unpack all of it and open `Team Builder.exe`.

## Install on a Mac with an Apple chip

1. Download [Team-Builder-Mac.zip](https://github.com/matheus-bica/team-builder/releases/latest/download/Team-Builder-Mac.zip), unpack it and move `Team Builder` to your Applications folder.
2. Open it. macOS stops it because the app is not from the App Store: open System Settings, Privacy & Security, scroll down and choose Open Anyway.
3. Follow steps 3 and 4 above.

## Updates

The app looks for new versions when it opens, when you list a key and every 15 minutes. It opens an **Update** screen, with the version you have and the new one, for the app and the addon. One button updates both, because they only work well as a pair. Restart WoW afterwards. Your key and characters stay. After the update the screen shows what changed, with a picture of before and after. **Versions** in Settings has the changes of every version, with the ones since your last update marked.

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

`/tb` shows the state and lets you copy the names, `/tb refresh` sends the list again, `/tb test` tests the connection, `/tb off` and `/tb on` pause it.

## Development

`npm install`, then `npm start`, `npm test`, `npm run build:mac` or `npm run build:windows` (both on a Mac).

[RELEASING.md](RELEASING.md) explains how to make a change and publish a new version.

Not affiliated with Blizzard, Raider.IO or Warcraft Logs.
