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
6. **Make the pictures** if there is something to see, and go through the list in [Good enough to publish](#good-enough-to-publish).
7. **Open the pull request**, in English, with:
   - what changes for the player, in one to three short sentences. These become the release text.
   - the before and after pictures
   - what you tested, and on which system: Windows, Mac, inside WoW

Leave the version in `package.json` and the text in `src/news.json` alone. They are set at the release, so two pull requests never claim the same number.

### Pictures

One command makes both pictures and draws the red box. It needs no WoW, no internet and no key, and leaves your own Team Builder alone:

```sh
npm run pictures -- --mark ".departed"
```

It opens the app twice, the newest version and your code, with the same made-up players in the same window, and takes both pictures. They land in `docs/pictures/next/`.

| Option | What it does | Example |
| --- | --- | --- |
| `--mark` | CSS selector of what changed, which gets the red box. Several with a comma | `--mark "#textsize"` |
| `--do` | JavaScript to run first, to get to the right screen | `--do "api.openPanel('settings')"` |
| `--from` | Another version for the before picture | `--from v1.7.0` |
| `--size` | Another window size. A side panel looks best in 1100x780 | `--size 1100x780` |

Then **look at both pictures** and check:

- [ ] The change is easy to see, also when the picture is small.
- [ ] The red box is around what changed and nothing else, and covers no text.
- [ ] Before and after show the same screen, so the change is the only difference.
- [ ] Made-up players only. Pictures are public.

The box is missing in the before picture when the old version does not have that part. That is right.

Make both on one computer, because Windows and Mac use different letters. Attach them to the pull request. `docs/` is not in Git, so do not commit them there.

Does the change need something the script cannot show, such as the game itself? Take both pictures by hand in the same way, and draw the box with `npx electron scripts/mark.js in.png after.png 40,120,600,80` (x, y, width and height in pixels).

### Good enough to publish

Every change meets this before it is merged:

- [ ] `npm test` passes, and new logic has a test that fails without it.
- [ ] Tried in the real app, not only in tests: the normal case, the empty list, and doing it twice. Someone leaves, for example: do they also come back when they apply again?
- [ ] Anything you can see was looked at in the full list, in Slim and next to an open player.
- [ ] A second person or agent reviewed the look and use: clear words, the same style as the buttons around it, readable contrast (4.5 or more), and it works with only the keyboard.
- [ ] It costs no extra Warcraft Logs points, or the pull request says how many.
- [ ] No decision in [AGENTS.md](AGENTS.md#decisions-already-made) is undone by accident.
- [ ] The pull request says what was **not** tested.

The release text follows one style: what the player notices, one to three sentences, simple words, no code names.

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

4. **Save the pictures** as `docs/pictures/1.8.0/before.png` and `after.png`. Take them from the pull request, or make them again with `npm run pictures` and rename the folder:

   ```sh
   mv docs/pictures/next docs/pictures/1.8.0
   ```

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

7. **Wait for [Windows check](https://github.com/matheus-bica/team-builder/actions/workflows/windows.yml) to pass.** Meanwhile check what was uploaded: the files are the ones you built, and the Mac download opens.

   ```sh
   mkdir check && gh release download v1.8.0 -D check
   for f in check/*.zip check/*.exe check/update.json; do cmp "$f" "dist/$(basename "$f")" && echo "$f is right"; done
   ```

   Open the app in `check/Team-Builder-Mac.zip`, look at the version in Settings, and remove the `check` folder.
8. **Make it the latest version.** From now on everyone gets it.

   ```sh
   gh release edit v1.8.0 --prerelease=false --latest
   ```

9. **Try the update** in an installed app: Settings, **Check for updates**. Then open **Versions** and look at the text and pictures. Before step 8 the app says it has the latest version, which is right.

### When something goes wrong

- **The Windows check fails:** do not make it the latest. Delete the prerelease, fix the problem, push, and start again at step 6 with the same number.

  ```sh
  gh release delete v1.8.0 --cleanup-tag
  ```

- **It is already the latest and has a bug:** fix it and publish a higher number. Apps never go back to a lower one.
- **`package-lock.json` has another Electron version:** the Update button cannot replace Electron. It sends people to the full download, so say that in the release text.
