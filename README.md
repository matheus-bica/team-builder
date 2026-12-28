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

## Update an installed copy

1. Open Team Builder. The packaged app checks for a new release at startup and every six hours while it runs. You can also use **Settings → Check for updates**.
2. Click **Update to …**. With the same Electron version, Team Builder applies the update, copies the bundled addon over the installed one, and restarts the app. Your settings, saved Warcraft Logs credentials, and characters are kept.
3. If the app opens the [latest release page](https://github.com/matheus-bica/team-builder/releases/latest), this update needs a full download. Quit Team Builder. On Windows, run the new installer over the existing installation or extract the new portable ZIP into a fresh folder. On macOS, replace the app in **Applications**. Open the new version and click **Update addon** if prompted. If you maintain the addon manually, extract the new addon ZIP into the same `Interface/AddOns/` folder and overwrite the files in `TeamBuilder`.
4. Restart WoW if it was running when the addon was updated.

## Run locally from source

Use Windows 11 or macOS with Git and Node.js 24 (including npm). WoW Retail is needed to test the live addon connection. The automated tests can run without WoW.

```sh
git clone https://github.com/matheus-bica/team-builder.git
cd team-builder
npm ci
npm start
```

If a packaged copy is already running, quit it before starting the development app. Follow [Connect the addon](#connect-the-addon) to select your WoW installation and install the addon. You can also copy `addon/TeamBuilder` from the checkout into `_retail_/Interface/AddOns/`.

In WoW, log in to a character and run `/tb test` to send three sample applicants to the app. This checks the screenshot connection without listing a real group. Run the automated tests from the repository root with `npm test`.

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

Run the packaging scripts on a Mac. For Apple silicon releases, use an Apple silicon Mac with native Node.js. The Windows build produces x64 artifacts and requires NSIS (`brew install makensis` with Homebrew).

| Command | Output in `dist/` |
| --- | --- |
| `npm run build:mac` | `Team Builder.app` for local use |
| `npm run build:mac -- share` | `Team-Builder-Mac.zip` for distribution |
| `npm run build:windows` | Windows installer, portable Windows ZIP, and standalone addon ZIP |

To publish, authenticate GitHub CLI with `gh auth login` using an account with write access to the repository. Place the existing private update signing key at `.update-key.pem` in the repository root. The key must match the public key bundled in the app. Keep it out of Git.

1. Choose the next app version and update both `package.json` and `package-lock.json`. For example, run `npm version patch --no-git-tag-version` for a patch release. Commit and push the release changes to the default branch before publishing.
2. Run `npm ci` and then `npm run release -- "Release notes"`. The release script runs the tests, builds the packages, signs `update.json`, publishes a GitHub prerelease, and starts the **Windows check** workflow.
3. Open **Actions → Windows check** and wait for the run for the new tag to pass. The workflow installs the prerelease on Windows. Its in-app update check uses the release currently marked **Latest**, so verify that the new assets are present before promoting the prerelease.
4. Promote the prerelease with the following command, replacing `vX.Y.Z` with the new tag. The app discovers the new release once GitHub marks it **Latest**.

   ```sh
   gh release edit vX.Y.Z --prerelease=false --latest
   ```

## How it works

The addon encodes the applicant list in a small black-and-white pattern and takes a screenshot. Team Builder reads the pattern and deletes the screenshot it consumed. The app looks up applicants on Raider.IO and Warcraft Logs. It stores the Warcraft Logs secret encrypted on your computer.

In WoW, use `/tb` to see the addon status, `/tb refresh` to resend your listed group's applicants, `/tb test` to check the connection, and `/tb off` or `/tb on` to pause or resume the addon.

Team Builder is unaffiliated with Blizzard, Raider.IO, and Warcraft Logs.
