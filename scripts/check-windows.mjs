// Tries a release on a real Windows: installer, addon, taskbar, update and uninstaller. Runs on GitHub, see .github/workflows/windows.yml.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const dir = path.join(process.env.LOCALAPPDATA, 'Programs', 'Team Builder'), exe = path.join(dir, 'Team Builder.exe'), data = path.join(process.env.RUNNER_TEMP, 'data');
const app = path.join(dir, 'resources', 'app'), wow = 'C:\\Program Files (x86)\\World of Warcraft\\_retail_';
const wait = (ms) => new Promise((done) => setTimeout(done, ms)), ok = (text) => console.log(`OK  ${text}`);
const stop = () => { try { execFileSync('taskkill', ['/F', '/T', '/IM', 'Team Builder.exe'], { stdio: 'ignore' }); } catch { /* not running */ } };
const start = () => spawn(exe, [`--user-data-dir=${data}`, '--remote-debugging-port=9377'], { detached: true, stdio: 'ignore' }).unref();

async function js(code) {
  const page = (await (await fetch('http://127.0.0.1:9377/json')).json()).find((t) => t.type === 'page'), socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((done, fail) => { socket.onopen = done; socket.onerror = fail; });
  return new Promise((done) => {
    socket.onmessage = (m) => { socket.close(); done(JSON.parse(m.data).result?.result?.value); };
    socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: code, awaitPromise: true, returnByValue: true } }));
  });
}
async function until(what, code, good) {
  let last;
  for (let i = 0; i < 60; i++) { last = await js(code).catch((e) => e.message); if (good(last)) return last; await wait(500); }
  assert.fail(`${what}: ${last}`);
}
const VERSION = 'document.querySelector("#version")?.textContent';

// Check the taskbar button and the native always-on-top style of the visible window.
const WINDOW = `
Add-Type @'
using System; using System.Text; using System.Runtime.InteropServices;
public class W {
  delegate bool F(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(F f, IntPtr l);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint c);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  public static string Look() { string r = "none"; EnumWindows((h, l) => { var s = new StringBuilder(99); GetWindowText(h, s, 99);
    if (s.ToString() == "Team Builder" && IsWindowVisible(h)) {
      int style = GetWindowLong(h, -20);
      r = (GetWindow(h, 4) == IntPtr.Zero && (style & 0x80) == 0 ? "button" : "no button")
        + (IsIconic(h) ? ", minimized" : ", open") + ((style & 0x08) != 0 ? ", always on top" : "");
    }
    return true; }, IntPtr.Zero); return r; }
}
'@
[W]::Look()`;
const look = () => execFileSync('powershell', ['-NoProfile', '-Command', WINDOW], { encoding: 'utf8' }).trim();

execFileSync(process.argv[2], ['/S']);
for (const file of [exe, path.join(dir, 'Uninstall.exe'), path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Team Builder.lnk')]) assert.ok(fs.existsSync(file), file);
ok('the installer puts the app and a Start menu shortcut in place');

fs.mkdirSync(wow, { recursive: true });
start();
ok(`the app opens: ${await until('open', VERSION, (v) => /^Version/.test(v))}`);
assert.equal(await js('document.querySelector("#step").textContent'), 'Install addon');
await js('document.querySelector("#step").click()');
await wait(1500);
assert.deepEqual(fs.readdirSync(path.join(wow, 'Interface', 'AddOns', 'TeamBuilder')).sort(), fs.readdirSync(path.join(app, 'addon', 'TeamBuilder')).sort());
ok('Install addon copies the addon into the WoW folder');

assert.equal(await js('api.saveKey("id", "a secret")'), true);
assert.ok(!fs.readFileSync(path.join(data, 'settings.json'), 'utf8').includes('a secret'));
ok('the key is stored encrypted');

assert.equal(look(), 'button, open, always on top');
ok('the app opens above other windows by default');
await js('document.querySelector("#normalwindow").click()');
await wait(500);
assert.equal(look(), 'button, open');
ok('the normal window option turns off always on top');
await js('document.querySelector("#hide").click()');
await wait(1500);
assert.equal(look(), 'button, minimized');
ok('Hide keeps the button in the taskbar');
execFileSync(exe, [`--user-data-dir=${data}`]); // opening it again shows the running one
await wait(1500);
assert.equal(look(), 'button, open');
ok('opening it again brings back a normal window');
await js('api.openPanel("settings"); document.querySelector("#normalwindow").click()');
await wait(500);
assert.equal(look(), 'button, open, always on top');
ok('switching the option off restores always on top');

// A real mouse, because Windows itself decides whether a click drags the window. The picture is put over the title bar, where Close once did nothing.
await js('api.openPanel("versions")');
await wait(1500);
await js('document.querySelector(".versions summary").parentNode.open = true; document.querySelector(".versions figure button").click(); document.querySelector("#large").style.marginTop = "0"');
await wait(3000);
const spot = JSON.parse(await js('(() => { const r = document.querySelector("#large button").getBoundingClientRect(), bar = document.querySelector(".bar").getBoundingClientRect(); return JSON.stringify({ x: Math.round(screenX + (r.x + r.width / 2) * devicePixelRatio), y: Math.round(screenY + (r.y + r.height / 2) * devicePixelRatio), open: document.querySelector("#large").open, over: r.y + r.height / 2 < bar.bottom }); })()'));
assert.ok(spot.open && spot.over, JSON.stringify(spot));
execFileSync('powershell', ['-NoProfile', '-Command', `Add-Type '[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y); [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, System.UIntPtr e);' -Name M -Namespace T
[T.M]::SetCursorPos(${spot.x}, ${spot.y}); Start-Sleep -Milliseconds 300; [T.M]::mouse_event(2,0,0,0,[UIntPtr]::Zero); Start-Sleep -Milliseconds 80; [T.M]::mouse_event(4,0,0,0,[UIntPtr]::Zero)`]);
await wait(700);
assert.equal(await js('document.querySelector("#large").open'), false, `Close did not react to the mouse at ${JSON.stringify(spot)}`);
ok('Close on a large picture works with the mouse, also over the title bar');
await js('api.openPanel(null)');

// An older version finds the published one, replaces itself and the addon, and still has the key.
stop();
await wait(1000);
const about = path.join(app, 'package.json');
fs.writeFileSync(about, fs.readFileSync(about, 'utf8').replace(/"version": "[^"]+"/, '"version": "0.0.1"'));
const toc = path.join(wow, 'Interface', 'AddOns', 'TeamBuilder', 'TeamBuilder.toc');
fs.writeFileSync(toc, 'old');
start();
const found = await until('update', 'api.state().then((s) => s.update?.version)', (v) => /^\d+\.\d+\.\d+$/.test(v)); // not the error from before it has started
await until('the update screen opens by itself', 'document.querySelector("#updatenow")?.textContent', (v) => v === 'Update app and addon');
await js('document.querySelector("#updatenow").click()').catch(() => {});
const after = await until('updated', 'api.state().then((s) => s.version)', (v) => v === found);
assert.equal(fs.readFileSync(toc, 'utf8'), fs.readFileSync(path.join(app, 'addon', 'TeamBuilder', 'TeamBuilder.toc'), 'utf8'));
assert.equal(await js('api.state().then((s) => s.settings.hasKey)'), true);
ok(`Update to ${found} works: now ${after}, with its addon, and the key is still there`);

stop();
execFileSync(path.join(dir, 'Uninstall.exe'), ['/S']);
for (let i = 0; i < 40 && fs.existsSync(exe); i++) await wait(500);
assert.ok(!fs.existsSync(exe));
assert.ok(fs.existsSync(path.join(data, 'settings.json')));
ok('the uninstaller removes the app and leaves the settings');
process.exit();
