// Draws red boxes in a release picture around what changed: npx electron scripts/mark.js in.png out.png x,y,width,height [more boxes], in pixels of the picture.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const [from, to, ...boxes] = process.argv.slice(2);
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadURL('about:blank');
  const png = await win.webContents.executeJavaScript(`(async () => {
    const img = new Image(); img.src = 'data:image/png;base64,${fs.readFileSync(from).toString('base64')}'; await img.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }), c = canvas.getContext('2d');
    c.drawImage(img, 0, 0);
    for (const box of ${JSON.stringify(boxes.map((b) => b.split(',').map(Number)))}) for (const [color, width] of [['#000', 14], ['#ff2d2d', 8]]) {
      c.strokeStyle = color; c.lineWidth = width; c.beginPath(); c.roundRect(...box, 14); c.stroke();
    }
    return canvas.toDataURL('image/png').split(',')[1];
  })()`);
  fs.writeFileSync(to, Buffer.from(png, 'base64'));
  app.exit();
}).catch((e) => { console.error(e); app.exit(1); });
