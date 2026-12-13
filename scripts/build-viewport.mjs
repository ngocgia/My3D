import { build } from 'esbuild';
import { writeFile } from 'node:fs/promises';
const worker = await build({ entryPoints: ['src/kernel/worker.ts'], bundle: true, minify: true, write: false, format: 'iife', platform: 'browser', target: 'es2022', external: ['node:*'] });
await writeFile('src/kernel/workerSource.ts', `// Tệp tự sinh; không sửa trực tiếp.\nexport const workerSource = ${JSON.stringify(worker.outputFiles[0].text)};\n`);
const result = await build({ entryPoints: ['src/viewport.ts'], bundle: true, minify: true, write: false, format: 'iife', platform: 'browser', target: 'es2020' });
const code = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const html = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><style>html,body{margin:0;overflow:hidden;width:100%;height:100%;background:#111d2c}canvas{display:block;touch-action:none}</style></head><body><script>${code}</script></body></html>`;
await writeFile('src/viewportHtml.ts', `// Tệp tự sinh từ scripts/build-viewport.mjs; không sửa trực tiếp.\nexport const viewportHtml = ${JSON.stringify(html)};\n`);
console.log('Đã đóng gói không gian 3D ngoại tuyến.');
