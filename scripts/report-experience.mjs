import { readFile, stat } from 'node:fs/promises';
import { summarizeExperience } from '../js/shared/experience-metrics.js';

const args = process.argv.slice(2);
if (args.length === 1 && args[0] === '--help') {
  console.log('Usage: node scripts/report-experience.mjs --input LOCAL_EXPORT.json [--as-of YYYY-MM-DD]\nReads an explicit local file only. Does not query or enable production analytics.');
} else {
  try {
    const allowed = new Set(['--input', '--as-of']), values = {};
    for (let index = 0; index < args.length; index += 2) {
      if (!allowed.has(args[index]) || !args[index + 1] || Object.hasOwn(values, args[index])) throw new Error('Invalid arguments; use --help');
      values[args[index]] = args[index + 1];
    }
    if (!values['--input']) throw new Error('An explicit local --input file is required');
    if ((await stat(values['--input'])).size > 32 * 1024 * 1024) throw new Error('Export exceeds 32 MiB');
    const data = JSON.parse(await readFile(values['--input'], 'utf8'));
    let rows;
    if (data?.version === 1 && Array.isArray(data.rows)) {
      rows = data.rows.map(({ receivedAt, ...row }) => row);
    } else if (Array.isArray(data) && data.every(part => Array.isArray(part.results))) {
      rows = data.flatMap(part => part.results.map(row => {
        if (!row || Object.keys(row).join(',') !== 'payload' || typeof row.payload !== 'string') throw new Error('Expected SELECT payload export');
        return JSON.parse(row.payload);
      }));
    } else if (Array.isArray(data)) rows = data;
    else throw new Error('Unsupported export format');
    const result = summarizeExperience(rows, values['--as-of'] ? { asOfDay: values['--as-of'] } : {});
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error('无法汇总匿名统计导出：' + error.message);
    process.exitCode = 1;
  }
}
