import { packager } from '@electron/packager';
import { createRequire } from 'module';
const electronVersion = createRequire(import.meta.url)('electron/package.json').version;
const want = (process.env.PLATFORMS || 'linux,win32,darwin').split(',');
const plats = [['linux','x64'],['win32','x64'],['darwin','x64'],['darwin','arm64']].filter(([p]) => want.includes(p));
for (const [platform, arch] of plats) {
  const p = await packager({ dir: 'app', out: 'out', overwrite: true, electronVersion, platform, arch, asar: true,
    name: 'Lullaby Shift', executableName: platform === 'linux' ? 'lullaby-shift' : 'Lullaby Shift',
    appBundleId: 'com.lullabyshift.game', appCategoryType: 'public.app-category.games', appVersion: '2.0.0', buildVersion: '2.0.0',
    icon: platform === 'darwin' ? '../art/icon.icns' : platform === 'win32' ? '../art/icon.ico' : undefined,
    win32metadata: { CompanyName: 'Lullaby Shift', ProductName: 'Lullaby Shift', FileDescription: 'Lullaby Shift' },
    extendInfo: { NSMicrophoneUsageDescription: 'Lullaby Shift listens for your breathing so you can hold your breath to hide.' },
    osxSign: false });
  console.log(p);
}
