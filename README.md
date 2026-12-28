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

The app finds new versions by itself and shows an **Update** button. Your key and characters stay.

## How it works

A WoW addon cannot talk to other programs. This one writes the applicant list to the game's own log file, `Logs/General.log`, and the app reads it there. If that does not work on your computer, `/tb pictures` sends it as a small black and white pattern in a screenshot instead, which the app reads and deletes. The names are only used to look the players up on Raider.IO and Warcraft Logs. Your key is stored encrypted on your computer.

In the game: `/tb` shows the state, `/tb refresh` sends the list again, `/tb test` tests the connection, `/tb off` and `/tb on` pause it.

## Development

`npm install`, then `npm start`, `npm test`, `npm run build:mac` or `npm run build:windows` (both on a Mac).

Not affiliated with Blizzard, Raider.IO or Warcraft Logs.
