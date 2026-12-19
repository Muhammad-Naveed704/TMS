import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const mark = await readFile(join(root, 'public/brand/fleetpulse-mark.svg'));
const foreground = await readFile(join(root, 'public/brand/fleetpulse-foreground.svg'));
const output = async (name, bytes) => {
  const path = join(root, name);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, bytes);
};
const png = (source, size, opaque = false) => {
  const image = sharp(source).resize(size, size);
  return opaque ? image.flatten({ background: '#0f5448' }).png().toBuffer() : image.png().toBuffer();
};

await output('public/brand/fleetpulse-mark.png', await png(mark, 512));
await output('mobile/assets/brand/mark.png', await png(mark, 512));
await output('app/apple-icon.png', await png(mark, 180, true));

const icoSizes = [16, 24, 32, 48, 64, 128, 256];
const frames = await Promise.all(icoSizes.map((size) => png(mark, size)));
const directory = Buffer.alloc(6 + frames.length * 16);
directory.writeUInt16LE(0, 0);
directory.writeUInt16LE(1, 2);
directory.writeUInt16LE(frames.length, 4);
let offset = directory.length;
frames.forEach((frame, index) => {
  const pos = 6 + index * 16;
  directory[pos] = icoSizes[index] === 256 ? 0 : icoSizes[index];
  directory[pos + 1] = directory[pos];
  directory.writeUInt16LE(1, pos + 4);
  directory.writeUInt16LE(32, pos + 6);
  directory.writeUInt32LE(frame.length, pos + 8);
  directory.writeUInt32LE(offset, pos + 12);
  offset += frame.length;
});
const ico = Buffer.concat([directory, ...frames]);
await output('app/favicon.ico', ico);
await output('mobile/windows/runner/resources/app_icon.ico', ico);

for (const [density, size] of Object.entries({ mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 })) {
  await output(`mobile/android/app/src/main/res/mipmap-${density}/ic_launcher.png`, await png(mark, size));
}
const adaptive = await png(foreground, 286);
await output('mobile/android/app/src/main/res/drawable-nodpi/ic_launcher_foreground.png',
  await sharp({ create: { width: 432, height: 432, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: adaptive, left: 73, top: 73 }]).png().toBuffer());
await output('mobile/android/app/src/main/res/drawable-nodpi/launch_mark.png', await png(mark, 196));

for (const platform of ['ios', 'macos']) {
  const folder = platform === 'ios'
    ? 'mobile/ios/Runner/Assets.xcassets/AppIcon.appiconset'
    : 'mobile/macos/Runner/Assets.xcassets/AppIcon.appiconset';
  const manifest = JSON.parse(await readFile(join(root, folder, 'Contents.json'), 'utf8'));
  for (const icon of manifest.images) {
    if (!icon.filename) continue;
    const size = Math.round(Number(icon.size.split('x')[0]) * Number(icon.scale.slice(0, -1)));
    await output(`${folder}/${icon.filename}`, await png(mark, size, platform === 'ios'));
  }
}
for (const [name, size] of Object.entries({ 'LaunchImage.png': 120, 'LaunchImage@2x.png': 240, 'LaunchImage@3x.png': 360 })) {
  await output(`mobile/ios/Runner/Assets.xcassets/LaunchImage.imageset/${name}`, await png(mark, size));
}

console.log('FleetPulse icons generated for web, Windows, Android, iOS and macOS.');
