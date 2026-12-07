import { useDatabase } from '../js/db.js';
import { runAll } from './harness.js';
import { resetDatabase } from './fixtures.js';
import { formatNumber } from '../js/format.js';

useDatabase('web-reader-test');

const SUITES = [
  './format.test.js',
  './epub-meta.test.js',
  './scanner.test.js',
  './backup.test.js',
  './replace-rules.test.js',
  './reader-style.test.js',
  './themes.test.js',
  './annotations.test.js',
  './morphology.test.js',
  './dictionary.test.js',
  './tts.test.js',
  './vocabulary.test.js',
  './reading-stats.test.js',
  './colors.test.js',
  './reader-controls.test.js',
  './state.test.js',
  './open-link.test.js',
];

for (const path of SUITES) {
  // eslint-disable-next-line no-await-in-loop
  await import(path);
}

const results = await runAll({ beforeEach: resetDatabase });
await resetDatabase();

const failed = results.filter((result) => !result.pass);
const summary = document.getElementById('summary');
summary.textContent = `${formatNumber(results.length - failed.length)} of ${formatNumber(results.length)} passed`
  + ` (${formatNumber(results.filter((r) => r.kind === 'positive').length)} positive, ${formatNumber(results.filter((r) => r.kind === 'negative').length)} negative)`;
summary.className = `summary ${failed.length ? 'fail' : 'pass'}`;

const escapeHtml = (text) => String(text).replace(/[&<>"]/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;',
}[char]));

document.getElementById('results').innerHTML = results.map((result) => `
  <tr>
    <td>${escapeHtml(result.suite)}</td>
    <td>${escapeHtml(result.name)}${result.error ? `<div class="error">${escapeHtml(result.error)}</div>` : ''}</td>
    <td class="kind-${result.kind}">${result.kind}</td>
    <td class="${result.pass ? 'pass' : 'fail'}">${result.pass ? 'PASS' : 'FAIL'}</td>
    <td class="num">${formatNumber(Math.round(result.ms))}</td>
  </tr>`).join('');

window.testResults = results.map(({ fn, ...rest }) => rest);
