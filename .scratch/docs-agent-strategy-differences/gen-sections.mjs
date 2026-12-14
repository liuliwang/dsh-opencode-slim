// Probe artifact: generate the exact routing section text per delegation
// strategy tier using the REAL buildRoutingText from the repo (no hand
// transcription). Roster: all five specialists enabled, 专家委派优先 on
// (specialistsFirst=true) — the plugin's default configuration.
import { buildRoutingText, SPECIALISTS } from '../../specialists.js';

const AGENT_IDS = ['explorer', 'oracle', 'designer', 'fixer', 'observer'];
const enabled = AGENT_IDS.map((code) => SPECIALISTS[code]);

const out = {};
for (const strategy of ['conservative', 'balanced', 'aggressive']) {
  out[strategy] = buildRoutingText(enabled, true, strategy);
}
console.log(JSON.stringify(out, null, 2));
