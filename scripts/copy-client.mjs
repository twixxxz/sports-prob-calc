import fs from 'node:fs';
import path from 'node:path';

const distDir = path.resolve('dist');
const outDir = path.resolve('public', 'dist');

fs.mkdirSync(outDir, { recursive: true });
for (const file of ['app.js', 'math.js']) {
  fs.copyFileSync(path.join(distDir, file), path.join(outDir, file));
}
