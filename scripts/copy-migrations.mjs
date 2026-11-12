import fs from 'node:fs';
import path from 'node:path';

const srcDir = path.resolve('electron', 'db', 'migrations');
const destDir = path.resolve('dist-electron', 'db', 'migrations');

fs.mkdirSync(destDir, { recursive: true });
for (const file of fs.readdirSync(srcDir)) {
  if (file.endsWith('.sql')) {
    fs.copyFileSync(path.join(srcDir, file), path.join(destDir, file));
  }
}
console.log('Copied SQL migrations to dist-electron/db/migrations');

