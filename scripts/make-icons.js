// Draws assets/icon.svg into the icon files for the Mac and Windows apps and the addon. Run with: npx electron scripts/make-icons.js (on a Mac)
const { app, BrowserWindow } = require('electron');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const assets = path.join(__dirname, '..', 'assets'), svg = fs.readFileSync(path.join(assets, 'icon.svg'), 'utf8');
// Windows icons fill the whole square, Mac icons keep an empty border.
const fullSize = svg.replace('viewBox="0 0 1024 1024"', 'viewBox="100 100 824 824"');

// An .ico file: a list of sizes and offsets, then the PNG files.
function ico(images) {
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(({ size, png }, i) => {
    const at = 6 + 16 * i;
    head.writeUInt8(size % 256, at); // 0 means 256
    head.writeUInt8(size % 256, at + 1);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(png.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += png.length;
  });
  return Buffer.concat([head, ...images.map((i) => i.png)]);
}

// The picture format WoW reads: uncompressed 32-bit TGA, bottom row first. Sides must be a power of two.
function tga(rgba, size) {
  const head = Buffer.alloc(18), pixels = Buffer.alloc(rgba.length);
  head[2] = 2;
  head.writeUInt16LE(size, 12);
  head.writeUInt16LE(size, 14);
  head[16] = 32;
  head[17] = 8; // bits of transparency
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const from = (y * size + x) * 4, to = ((size - 1 - y) * size + x) * 4;
    pixels.set([rgba[from + 2], rgba[from + 1], rgba[from], rgba[from + 3]], to);
  }
  return Buffer.concat([head, pixels]);
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadURL('data:text/html,<p>');
  const draw = async (source, size, result = 'c.toDataURL("image/png")') => {
    const sized = source.replace('<svg ', `<svg width="${size}" height="${size}" `);
    const url = await win.webContents.executeJavaScript(`new Promise((done, fail) => { const i = new Image(); i.onerror = () => fail(new Error('svg')); i.onload = () => { const c = document.createElement('canvas'); c.width = c.height = ${size}; c.getContext('2d').drawImage(i, 0, 0); done(${result}); }; i.src = 'data:image/svg+xml;base64,${Buffer.from(sized).toString('base64')}'; })`);
    return typeof url === 'string' ? Buffer.from(url.split(',')[1], 'base64') : url;
  };
  const set = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'icons-')), 'icon.iconset');
  fs.mkdirSync(set);
  for (const size of [16, 32, 128, 256, 512]) for (const scale of [1, 2]) fs.writeFileSync(path.join(set, `icon_${size}x${size}${scale === 2 ? '@2x' : ''}.png`), await draw(svg, size * scale));
  execFileSync('iconutil', ['-c', 'icns', set, '-o', path.join(assets, 'icon.icns')]);
  const images = [];
  for (const size of [16, 24, 32, 48, 64, 128, 256]) images.push({ size, png: await draw(fullSize, size) });
  fs.writeFileSync(path.join(assets, 'icon.ico'), ico(images));
  fs.writeFileSync(path.join(__dirname, '..', 'addon', 'TeamBuilder', 'icon.tga'), tga(await draw(fullSize, 64, `[...c.getContext('2d').getImageData(0, 0, 64, 64).data]`), 64));
  if (process.env.PREVIEW) { fs.writeFileSync(path.join(process.env.PREVIEW, 'icon-512.png'), await draw(svg, 512)); fs.writeFileSync(path.join(process.env.PREVIEW, 'icon-32.png'), images[2].png); }
  app.quit();
}).catch((e) => { console.error(e); app.exit(1); });
