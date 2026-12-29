# How to update Team Builder

Every change follows the same path: a pull request, then one release for Windows, Mac and the addon together, with a before and after picture.

| Who | Does what |
| --- | --- |
| Whoever makes the change | Part 1: branch, tests, pictures, pull request |
| Matheus | Part 2: approves, publishes, makes it the latest version |

Only Matheus can publish. Apps accept only updates signed with `.update-key.pem`, which stays on that computer. Never commit it or send it to anyone. If it is lost, nobody can update with the button anymore.

## Part 1: make a change

1. **Start from the newest `main`.** Look in `src/news.json` first: your change may already be there.

   ```sh
   git switch main && git pull --ff-only
   git switch -c short-name
   npm ci
   ```

2. **Make one change per pull request.** Small ones go in faster.
3. **Update the README** if people will use the app differently.
4. **Did you change anything in `addon/`?** Raise `## Version` in `addon/TeamBuilder/TeamBuilder.toc`. The addon has its own number, separate from the app.
5. **Run the tests:** `npm test`. Also try the change in the app with `npm start` (quit the installed app first).
6. **Make the pictures** (see below), if there is something to see.
7. **Open the pull request**, in English, with:
   - what changes for the player, in one to three short sentences. These become the release text.
   - the before and after pictures
   - what you tested, and on which system: Windows, Mac, inside WoW

Leave the version in `package.json` and the text in `src/news.json` alone. They are set at the release, so two pull requests never claim the same number.

### Pictures

- Two files, `before.png` and `after.png`: same window size, same screen, same players.
- **Made-up players only.** Pictures are public. `/tb test` in WoW sends three made-up players to the app.
- Take `before.png` with the released version and `after.png` with your change. Capture only the Team Builder window.
- Put a **red box** around what changed, always with this script, so all versions look the same:

  ```sh
  npx electron scripts/mark.js in.png after.png 40,120,600,80
  ```

  The numbers are x, y, width and height in pixels of the picture. Add more boxes with a space between them. If the old version has nothing to point at, leave `before.png` without a box.
- Attach them to the pull request. `docs/` is not in Git, so do not try to commit them there.

## Part 2: publish

This needs a Mac with an Apple chip, `brew install makensis`, `gh auth login` and `.update-key.pem` in the project folder.

1. **Merge the pull request**, then get the newest code:

   ```sh
   git switch main && git pull --ff-only
   npm ci
   ```

2. **Choose the number.**

   | Change | Example |
   | --- | --- |
   | Only fixes or small improvements | 1.7.1 → 1.7.2 |
   | Something new | 1.7.1 → 1.8.0 |

   ```sh
   npm version 1.8.0 --no-git-tag-version
   ```

3. **Write what changed**, as the new first entry in `src/news.json`:

   ```json
   {"version": "1.8.0", "date": "2027-01-15", "changes": ["What the player notices, in simple words."]},
   ```

   The Versions page, the screen after an update and the GitHub release all use this text. Nothing to see in this version? Add `"pictures": false`.

4. **Save the pictures** as `docs/pictures/1.8.0/before.png` and `after.png`, with the red boxes already in them.
5. **Check the release text**, then commit and push. Push before the next step, because GitHub puts the release on the newest pushed code.

   ```sh
   NOTES=1 npm run -s release
   git commit -am "1.8.0: what changed"
   git push
   ```

6. **Build and upload everything.** Do not edit project files while this runs.

   ```sh
   npm run -s release
   ```

   It runs the tests, builds the files below, uploads them as a **prerelease** and starts the Windows check. Installed apps do not see a prerelease yet.

   | File | For |
   | --- | --- |
   | `Team-Builder-Setup.exe` | Windows, installer |
   | `Team-Builder-Windows.zip` | Windows, without installing |
   | `Team-Builder-Mac.zip` | Mac with an Apple chip |
   | `Team-Builder-Addon.zip` | The addon alone |
   | `update.json` | The Update button in the app |

7. **Wait for [Windows check](https://github.com/matheus-bica/team-builder/actions/workflows/windows.yml) to pass**, and open the Mac download once yourself.
8. **Make it the latest version.** From now on everyone gets it.

   ```sh
   gh release edit v1.8.0 --prerelease=false --latest
   ```

9. **Try the update** in an installed app: Settings, **Check for updates**. Then open **Versions** and look at the text and pictures.

### When something goes wrong

- **The Windows check fails:** do not make it the latest. Delete the prerelease, fix the problem, push, and start again at step 6 with the same number.

  ```sh
  gh release delete v1.8.0 --cleanup-tag
  ```

- **It is already the latest and has a bug:** fix it and publish a higher number. Apps never go back to a lower one.
- **`package-lock.json` has another Electron version:** the Update button cannot replace Electron. It sends people to the full download, so say that in the release text.
