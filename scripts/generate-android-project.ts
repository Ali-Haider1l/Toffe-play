import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_APP_CONFIG, DEFAULT_CHANNELS, buildDefaultEpg } from '../src/data/defaults';
import { generateAndroidProjectFiles } from '../src/utils/androidTemplates';

const root = process.cwd();
const files = generateAndroidProjectFiles(DEFAULT_APP_CONFIG, DEFAULT_CHANNELS, buildDefaultEpg());
const required = [
  'app/src/main/AndroidManifest.xml',
  'app/build.gradle.kts',
  'app/src/main/java/com/toffeelive/webos/tv/ui/MainActivity.kt',
  'app/src/main/java/com/toffeelive/webos/tv/ui/PlayerActivity.kt',
  'app/src/main/assets/seed_channels.json',
  '.github/workflows/build-apk.yml',
];
const paths = new Set(files.map((file) => file.zipPath));
for (const item of required) {
  if (!paths.has(item)) throw new Error('Missing generated Android project file: ' + item);
}
const syncSource = files.find((file) => file.path === 'SyncManager.kt')?.content ?? '';
const expectedM3uLine = 'val lines = text.replace(' + JSON.stringify('\r\n') + ', ' + JSON.stringify('\n') + ').replace(' + JSON.stringify('\r') + ', ' + JSON.stringify('\n') + ').split(' + JSON.stringify('\n') + ')';
if (!syncSource.includes(expectedM3uLine)) {
  throw new Error('Android M3U parser must normalize CRLF and LF line endings before splitting.');
}
for (const file of files) {
  const target = path.join(root, file.zipPath);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, file.content, 'utf8');
}
console.log('Generated ' + files.length + ' Android project files.');
