// Makes dist/Team Builder.app: Electron with this app's name and icon, and the app and the addon inside. For this Mac only, it is not signed.
// With "share" it makes dist/Team-Builder-Mac.zip for other people instead, and leaves the app above alone.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.join(import.meta.dirname, '..'), share = process.argv[2] === 'share', dist = path.join(root, 'dist'), out = path.join(dist, share ? 'mac' : '', 'Team Builder.app'), contents = path.join(out, 'Contents'), resources = path.join(contents, 'Resources');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.dirname(out), { recursive: true });
execFileSync('cp', ['-Rc', path.join(root, 'node_modules', 'electron', 'dist', 'Electron.app'), out]);

// Do not sign your own one again. macOS ties the saved Warcraft Logs key to the program file, so an unchanged one keeps access.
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

// A downloaded app without a matching signature is called damaged by macOS. This one is signed without an Apple account, so it still asks once.
if (share) {
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', out], { stdio: 'ignore' });
  execFileSync('codesign', ['--verify', '--deep', '--strict', out]);
  fs.rmSync(path.join(dist, 'Team-Builder-Mac.zip'), { force: true });
  execFileSync('ditto', ['-c', '-k', '--keepParent', out, path.join(dist, 'Team-Builder-Mac.zip')]); // zip would break the links inside
  fs.rmSync(path.dirname(out), { recursive: true });
}
console.log(share ? 'dist/Team-Builder-Mac.zip' : 'dist/Team Builder.app');
