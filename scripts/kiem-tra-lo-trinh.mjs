import { readFileSync } from 'node:fs';

const lines = readFileSync(new URL('../LO_TRINH.md', import.meta.url), 'utf8').split(/\r?\n/);
const items = new Map();
const phases = new Map();
const errors = [];
let phase;
for (const [index, line] of lines.entries()) {
  const heading = line.match(/^## (G[1-8]) · (.+)$/);
  if (heading) {
    phase = heading[1];
    if (phases.has(phase)) errors.push('Trùng giai đoạn ' + phase);
    phases.set(phase, { name: heading[2], done: 0, total: 0 });
  }
  if (!line.startsWith('- [')) continue;
  const match = line.match(/^- \[([ xX])\] \*\*#([1-9]\d*)\*\* (🔴|🟠|🔵) \*\*(.+)\*\* — (.+)$/u);
  if (!match || !phase) {
    errors.push('Dòng ' + (index + 1) + ' chưa đúng mẫu checklist.');
    continue;
  }
  const id = Number(match[2]);
  if (id > 183) errors.push('Mã ngoài phạm vi #' + id);
  if (items.has(id)) errors.push('Trùng mã #' + id);
  const done = match[1] !== ' ';
  items.set(id, done);
  const group = phases.get(phase);
  group.total++;
  if (done) group.done++;
}
for (let id = 1; id <= 183; id++) if (!items.has(id)) errors.push('Thiếu mã #' + id);
if (phases.size !== 8) errors.push('Cần đủ 8 giai đoạn.');
if (errors.length) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
} else {
  for (const [key, group] of phases) {
    const count = group.total ? group.done + '/' + group.total : 'ngoài 183 mục';
    console.log(key + ' · ' + group.name + ' — ' + count);
  }
  const done = [...items.values()].filter(Boolean).length;
  console.log('Đủ 183 mã duy nhất. Đã hoàn thành ' + done + '/183. Còn ' + (183 - done) + ' mục.');
}
