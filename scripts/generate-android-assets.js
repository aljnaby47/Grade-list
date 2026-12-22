import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

const RES_DIR = path.resolve('android/app/src/main/res');
const ICON_SVG = path.resolve('public/icon.svg');

const LAUNCHER_SIZES = [
  { folder: 'mipmap-mdpi', icon: 48, foreground: 108 },
  { folder: 'mipmap-hdpi', icon: 72, foreground: 162 },
  { folder: 'mipmap-xhdpi', icon: 96, foreground: 216 },
  { folder: 'mipmap-xxhdpi', icon: 144, foreground: 324 },
  { folder: 'mipmap-xxxhdpi', icon: 192, foreground: 432 },
];

const SPLASH_PORT_SIZES = [
  { folder: 'drawable', w: 480, h: 800 },
  { folder: 'drawable-port-mdpi', w: 320, h: 480 },
  { folder: 'drawable-port-hdpi', w: 480, h: 800 },
  { folder: 'drawable-port-xhdpi', w: 720, h: 1280 },
  { folder: 'drawable-port-xxhdpi', w: 960, h: 1600 },
  { folder: 'drawable-port-xxxhdpi', w: 1280, h: 1920 },
  { folder: 'drawable-land-mdpi', w: 480, h: 320 },
  { folder: 'drawable-land-hdpi', w: 800, h: 480 },
  { folder: 'drawable-land-xhdpi', w: 1280, h: 720 },
  { folder: 'drawable-land-xxhdpi', w: 1600, h: 960 },
  { folder: 'drawable-land-xxxhdpi', w: 1920, h: 1280 },
];

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

async function generateAndroidAssets() {
  if (!fs.existsSync(RES_DIR)) {
    console.error('Android res directory not found. Run "npx cap add android" first.');
    process.exit(1);
  }

  const svgBuffer = fs.readFileSync(ICON_SVG);

  // Launcher icons (ic_launcher, ic_launcher_round, ic_launcher_foreground)
  for (const { folder, icon, foreground } of LAUNCHER_SIZES) {
    const outDir = path.join(RES_DIR, folder);
    ensureDir(outDir);

    await sharp(svgBuffer)
      .resize(icon, icon)
      .png()
      .toFile(path.join(outDir, 'ic_launcher.png'));

    const roundMask = Buffer.from(
      `<svg width="${icon}" height="${icon}"><circle cx="${icon / 2}" cy="${icon / 2}" r="${icon / 2}" fill="#fff"/></svg>`
    );
    await sharp(svgBuffer)
      .resize(icon, icon)
      .composite([{ input: roundMask, blend: 'dest-in' }])
      .png()
      .toFile(path.join(outDir, 'ic_launcher_round.png'));

    const fgInner = Math.round(foreground * 0.64);
    const fgPad = Math.floor((foreground - fgInner) / 2);
    await sharp(svgBuffer)
      .resize(fgInner, fgInner)
      .extend({
        top: fgPad,
        bottom: foreground - fgInner - fgPad,
        left: fgPad,
        right: foreground - fgInner - fgPad,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      })
      .png()
      .toFile(path.join(outDir, 'ic_launcher_foreground.png'));
  }

  // Splash screens matching the exact #0f172a / #1e3a8a brand theme
  for (const { folder, w, h } of SPLASH_PORT_SIZES) {
    const outDir = path.join(RES_DIR, folder);
    ensureDir(outDir);

    const iconSize = Math.round(Math.min(w, h) * 0.34);
    const iconBuf = await sharp(svgBuffer).resize(iconSize, iconSize).png().toBuffer();

    const bgSvg = Buffer.from(
      `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#1e3a8a"/>
            <stop offset="55%" stop-color="#172554"/>
            <stop offset="100%" stop-color="#0f172a"/>
          </linearGradient>
        </defs>
        <rect width="${w}" height="${h}" fill="url(#bg)"/>
      </svg>`
    );

    await sharp(bgSvg)
      .composite([
        {
          input: iconBuf,
          left: Math.round((w - iconSize) / 2),
          top: Math.round((h - iconSize) / 2),
        },
      ])
      .png()
      .toFile(path.join(outDir, 'splash.png'));
  }

  console.log('Android launcher icons and splash screens generated successfully!');
}

generateAndroidAssets().catch((err) => {
  console.error('Error generating Android assets:', err);
  process.exit(1);
});
