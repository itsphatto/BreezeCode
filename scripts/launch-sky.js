// Takes the splash's picture of the sky (assets/brand/LaunchSky.webp) from launch.css, at the start of its drift.
// Run after changing the sky's look: npx electron scripts/launch-sky.js
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');

app.setPath('userData', path.join(app.getPath('temp'), 'breeze-launch-sky'));
app.commandLine.appendSwitch('force-device-scale-factor', '1');
app.whenReady().then(async () => {
  const w = new BrowserWindow({ width: 1440, height: 900, frame: false, show: false, webPreferences: { offscreen: true } });
  await w.loadFile(path.join(ROOT, 'src/renderer/launch.html'));
  // data-holiday with a name no rule has: the drawn sky, in its usual colours.
  await w.webContents.executeJavaScript("document.documentElement.dataset.holiday = 'none'");
  await w.webContents.insertCSS('.launch { border-radius: 0 !important; } .launch-logo { display: none !important; } .launch-sky { opacity: 1 !important; }');
  await new Promise(done => setTimeout(done, 1500));
  const png = (await w.webContents.capturePage()).toDataURL();
  const webp = await w.webContents.executeJavaScript(`new Promise((done, fail) => {
    const i = new Image();
    i.onerror = fail;
    i.onload = () => { const c = new OffscreenCanvas(i.width, i.height); c.getContext('2d').drawImage(i, 0, 0);
      c.convertToBlob({ type: 'image/webp', quality: .95 }).then(b => { const r = new FileReader(); r.onload = () => done(r.result); r.readAsDataURL(b); }, fail); };
    i.src = ${JSON.stringify(png)};
  })`);
  const file = path.join(ROOT, 'assets/brand/LaunchSky.webp');
  fs.writeFileSync(file, Buffer.from(webp.split(',')[1], 'base64'));
  console.log(`${file}: ${Math.round(fs.statSync(file).size / 1024)} KB`);
  app.exit(0);
}).catch(e => { console.error(e); app.exit(1); });
