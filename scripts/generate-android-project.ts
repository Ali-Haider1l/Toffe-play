import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_APP_CONFIG, DEFAULT_CHANNELS, buildDefaultEpg } from '../src/data/defaults';
import { generateAndroidProjectFiles } from '../src/utils/androidTemplates';

const root = process.cwd();
const files = generateAndroidProjectFiles(DEFAULT_APP_CONFIG, DEFAULT_CHANNELS, buildDefaultEpg());
const required = [
  'app/src/main/AndroidManifest.xml',
  'app/build.gradle.kts',
  'app/proguard-rules.pro',
  'app/src/main/java/com/toffeelive/webos/tv/ui/MainActivity.kt',
  'app/src/main/java/com/toffeelive/webos/tv/ui/PlayerActivity.kt',
  'app/src/main/java/com/toffeelive/webos/tv/sync/SyncManager.kt',
  'app/src/main/assets/seed_channels.json',
];
const paths = new Set(files.map((file) => file.zipPath));
for (const item of required) {
  if (!paths.has(item)) throw new Error('Missing generated Android project file: ' + item);
}

// Validate generated Kotlin & JSON before writing to disk
for (const file of files) {
  if (file.content.includes('\r')) {
    throw new Error('Raw CR character found in generated file: ' + file.zipPath);
  }
  if (file.zipPath.endsWith('.json')) {
    JSON.parse(file.content);
  }
  if (file.zipPath.endsWith('.kt')) {
    file.content.split('\n').forEach((line, idx) => {
      const trimmed = line.trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) return;
      let quotes = 0;
      for (let i = 0; i < line.length; i++) {
        if (line[i] === '"' && line[i - 1] !== '\\') quotes += 1;
      }
      if (quotes % 2 !== 0) {
        throw new Error(`Unclosed string literal in ${file.zipPath}:${idx + 1}: ${line}`);
      }
    });
  }
}

for (const file of files) {
  // Don't overwrite the repository's own workflow when run from CI
  if (file.zipPath === '.github/workflows/build-apk.yml' && fs.existsSync(path.join(root, '.github/workflows/build-android-apk.yml'))) {
    continue;
  }
  const target = path.join(root, file.zipPath);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, file.content, 'utf8');
}
console.log('Generated and verified ' + files.length + ' Android project files.');
