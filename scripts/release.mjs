// Publishes the version in package.json on GitHub, where the running apps find it: npm run release
// What changed is the first entry of src/news.json, which the app also shows after the update. Its pictures are docs/pictures/<version>/before.png and after.png,
// with made-up players only and a red box around the change (npm run pictures). Nothing to see in this version? Put "pictures": false in the entry.
// It is first tried on a real Windows at GitHub, and only becomes the latest version when that works.
// Needs `gh auth login` and .update-key.pem, the private half of the key in src/update.js. Losing that file means nobody can update by button.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url), root = path.join(import.meta.dirname, '..'), dist = path.join(root, 'dist');
const { pack } = require('../src/update.js'), { version } = require('../package.json'), electron = require('electron/package.json').version;
const run = (command, ...args) => execFileSync(command, args, { cwd: root, stdio: 'inherit' });

const [news] = require('../src/news.json'), pictures = news.pictures === false ? [] : ['before.png', 'after.png'].map((name) => path.join(root, 'docs', 'pictures', version, name));
if (news.version !== version) throw new Error(`src/news.json has no entry for ${version}`);
for (const file of pictures) if (!fs.existsSync(file)) throw new Error(`Missing picture: ${file}`);
const addon = /^## Version: *(\S+)/m.exec(fs.readFileSync(path.join(root, 'addon', 'TeamBuilder', 'TeamBuilder.toc'), 'utf8'))[1];
const notes = [news.changes.map((text) => `- ${text}`).join('\n'), `The addon is version ${addon}.`, '**To update:** press Update in the app. Restart WoW if your addon was older.',
  ...pictures.map((file) => { const name = path.basename(file, '.png'), title = name === 'before' ? 'Before' : 'After'; return `### ${title}\n\n![${title} ${version}](https://github.com/matheus-bica/team-builder/releases/download/v${version}/${name}.png)`; })].join('\n\n');
if (process.env.NOTES) { console.log(notes); process.exit(); }

run('npm', 'test', '--silent');
run('npm', 'run', '-s', 'build:windows');
run('npm', 'run', '-s', 'build:mac', '--', 'share');
const app = path.join(dist, 'Team Builder', 'resources', 'app'), files = {};
for (const entry of fs.readdirSync(app, { recursive: true, withFileTypes: true })) {
  if (entry.isFile()) { const file = path.join(entry.parentPath, entry.name); files[path.relative(app, file)] = fs.readFileSync(file).toString('base64'); }
}
fs.writeFileSync(path.join(dist, 'update.json'), pack({ version, electron, files }, fs.readFileSync(path.join(root, '.update-key.pem'))));
if (process.env.DRY) process.exit();
run('gh', 'release', 'create', `v${version}`, ...['update.json', 'Team-Builder-Setup.exe', 'Team-Builder-Windows.zip', 'Team-Builder-Mac.zip', 'Team-Builder-Addon.zip'].map((name) => path.join(dist, name)), ...pictures, '--title', `Team Builder ${version}`, '--notes', notes, '--prerelease');
run('gh', 'workflow', 'run', 'windows.yml', '-f', `tag=v${version}`);
console.log(`Trying it on Windows. When that worked: gh release edit v${version} --prerelease=false --latest`);
