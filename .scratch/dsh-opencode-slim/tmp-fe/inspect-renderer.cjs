// Dump renderEntry — final prop merge + component invocation.
'use strict';
const fs = require('fs');
const s = fs.readFileSync('dsh__node_modules__@deepseek-ai__dsh-client-ui-renderer__lib__client.js', 'utf8');
function dump(needle, before, after, max) {
  let i = -1; let c = 0;
  while ((i = s.indexOf(needle, i + 1)) >= 0 && c < (max || 5)) {
    console.log('\n===== ' + needle + ' @' + i);
    console.log(s.slice(Math.max(0, i - before), i + after));
    c++;
  }
  if (c === 0) console.log('\n===== ' + needle + ' : no hits');
}
dump('function renderEntry', 0, 2200, 1);
dump('function standardKit', 0, 1200, 1);
