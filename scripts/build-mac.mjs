// Makes dist/Team Builder.app: Electron with this app's name and icon, and the app and the addon inside. For this Mac only, it is not signed.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.join(import.meta.dirname, '..'), out = path.join(root, 'dist', 'Team Builder.app'), contents = path.join(out, 'Contents'), resources = path.join(contents, 'Resources');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.dirname(out), { recursive: true });
execFileSync('cp', ['-Rc', path.join(root, 'node_modules', 'electron', 'dist', 'Electron.app'), out]);

// Do not sign it again. macOS ties the saved Warcraft Logs key to the program file, so an unchanged one keeps access.
fs.renameSync(path.join(contents, 'MacOS', 'Electron'), path.join(contents, 'MacOS', 'Team Builder'));
const names = { CFBundleName: 'Team Builder', CFBundleDisplayName: 'Team Builder', CFBundleExecutable: 'Team Builder', CFBundleIdentifier: 'local.teambuilder', CFBundleIconFile: 'icon.icns', LSApplicationCategoryType: 'public.app-category.utilities' };
for (const [key, value] of Object.entries(names)) execFileSync('plutil', ['-replace', key, '-string', value, path.join(contents, 'Info.plist')]);
execFileSync('plutil', ['-remove', 'ElectronAsarIntegrity', path.join(contents, 'Info.plist')]);
fs.rmSync(path.join(resources, 'default_app.asar'));
fs.rmSync(path.join(resources, 'electron.icns'));
fs.cpSync(path.join(root, 'assets', 'icon.icns'), path.join(resources, 'icon.icns'));

const inside = path.join(resources, 'app');
for (const part of ['src', 'addon']) fs.cpSync(path.join(root, part), path.join(inside, part), { recursive: true, filter: (file) => path.basename(file) !== '.DS_Store' });
fs.cpSync(path.join(root, 'assets', 'icon.ico'), path.join(inside, 'assets', 'icon.ico')); // unused here, but an update is the same for both
const { scripts, devDependencies, ...app } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')); // productName stays "Group Lookup": the data folder and the saved key use it
fs.writeFileSync(path.join(inside, 'package.json'), JSON.stringify(app, null, 2));
console.log('dist/Team Builder.app');
