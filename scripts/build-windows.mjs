// Makes dist/Team-Builder-Windows.zip: Electron for Windows with this app and the addon inside, and dist/Team-Builder-Addon.zip: only the addon.
// dist/Team-Builder-Update.zip has only the part that changes between versions, to copy over an unpacked app with the same Electron. Runs on macOS (uses unzip and zip).
import { downloadArtifact } from '@electron/get';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { NtExecutable, NtExecutableResource, Data, Resource } from 'resedit';

const root = path.join(import.meta.dirname, '..'), dist = path.join(root, 'dist'), out = path.join(dist, 'Team Builder');
const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const { version } = read('node_modules/electron/package.json');

const zip = await downloadArtifact({ version, platform: 'win32', arch: 'x64', artifactName: 'electron', checksums: read('node_modules/electron/checksums.json') });
fs.rmSync(out, { recursive: true, force: true });
for (const name of ['Team-Builder-Windows.zip', 'Team-Builder-Addon.zip', 'Team-Builder-Update.zip']) fs.rmSync(path.join(dist, name), { force: true });
fs.mkdirSync(out, { recursive: true });
execFileSync('unzip', ['-q', zip, '-d', out]);

// The name and icon that Explorer, the taskbar and Task Manager show are inside the exe.
const exe = NtExecutable.from(fs.readFileSync(path.join(out, 'electron.exe'))), resources = NtExecutableResource.from(exe);
const [icons] = Resource.IconGroupEntry.fromEntries(resources.entries), [info] = Resource.VersionInfo.fromEntries(resources.entries);
Resource.IconGroupEntry.replaceIconsForResource(resources.entries, icons.id, icons.lang, Data.IconFile.from(fs.readFileSync(path.join(root, 'assets', 'icon.ico'))).icons.map((i) => i.data));
for (const language of info.getAllLanguagesForStringValues()) info.setStringValues(language, { ProductName: 'Team Builder', FileDescription: 'Team Builder', InternalName: 'Team Builder', OriginalFilename: 'Team Builder.exe', CompanyName: '' });
info.outputToResourceEntries(resources.entries);
resources.outputResource(exe);
fs.writeFileSync(path.join(out, 'Team Builder.exe'), Buffer.from(exe.generate()));
fs.rmSync(path.join(out, 'electron.exe'));
fs.rmSync(path.join(out, 'resources', 'default_app.asar'));

const inside = path.join(out, 'resources', 'app');
for (const part of ['src', 'addon']) fs.cpSync(path.join(root, part), path.join(inside, part), { recursive: true, filter: (file) => path.basename(file) !== '.DS_Store' });
fs.cpSync(path.join(root, 'assets', 'icon.ico'), path.join(inside, 'assets', 'icon.ico')); // for the icon next to the clock
const { scripts, devDependencies, ...app } = read('package.json');
fs.writeFileSync(path.join(inside, 'package.json'), JSON.stringify(app, null, 2));
fs.writeFileSync(path.join(out, 'READ ME FIRST.txt'), [
  'Team Builder, for Windows 11 and newer', '',
  '1. Unpack the whole zip, for example to your Documents folder.',
  '2. Start "Team Builder.exe". Windows warns because the app is not signed: choose More info, then Run anyway.',
  '3. The app asks to put the addon in WoW: press Install addon. Restart WoW if it is running.',
  '   If it cannot find WoW, choose your World of Warcraft folder first.',
  '   Or unpack Team-Builder-Addon.zip into World of Warcraft\\_retail_\\Interface\\AddOns.',
  '4. In Settings, save your Warcraft Logs key.',
  '5. List a group in WoW. Ctrl+Shift+L shows or hides the window, Ctrl+Shift+Y opens your own parses.', '',
].join('\r\n'));

execFileSync('zip', ['-qr', 'Team-Builder-Windows.zip', 'Team Builder'], { cwd: dist });
execFileSync('zip', ['-qr', 'Team-Builder-Update.zip', 'Team Builder/resources/app'], { cwd: dist });
execFileSync('zip', ['-qr', path.join(dist, 'Team-Builder-Addon.zip'), 'TeamBuilder', '-x', '*.DS_Store'], { cwd: path.join(root, 'addon') });
fs.rmSync(path.join(dist, 'Team-Builder-Setup.exe'), { force: true });
execFileSync('makensis', ['-V2', `-DROOT=${root}`, `-DDIST=${dist}`, path.join(root, 'scripts', 'setup.nsi')], { stdio: 'inherit' }); // brew install makensis
console.log(`dist/Team-Builder-Setup.exe and dist/Team-Builder-Windows.zip, ${Math.round(fs.statSync(path.join(dist, 'Team-Builder-Windows.zip')).size / 1e6)} MB, Electron ${version}`);
