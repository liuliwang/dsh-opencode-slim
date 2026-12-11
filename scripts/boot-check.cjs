#!/usr/bin/env node
// Live-page probe for the DESKTOP app's GUI (dsh-app:// window).
//
// Reloads the plugin settings page, dumps the boot graph membership, the
// 智能体委派 section mount state and ALL console output (first 30 events) —
// the fastest way to see why a client half did not mount (rejected $mount,
// claim failures, silent 未连接).
//
// Usage: node scripts/boot-check.cjs <gui-port>
//   <gui-port> is the port the desktop app's daemon printed (see the GUI URL
//   in the session context, e.g. http://127.0.0.1:56560 -> 56560).
//
// The CDP endpoint comes from the desktop app's own browser host profile:
//   %USERPROFILE%\.dsh\dsh-builtin-browser-host\edge-profile\DevToolsActivePort
// (first line = port). The window is the one whose URL contains <gui-port>.
'use strict';
const fs = require('fs');

const PORT = process.argv[2];
if (!PORT) {
  console.error('usage: node scripts/boot-check.cjs <gui-port>');
  process.exit(2);
}
const port = fs.readFileSync(
  process.env.USERPROFILE + '\\.dsh\\dsh-builtin-browser-host\\edge-profile\\DevToolsActivePort',
  'utf8',
).split(/\r?\n/)[0].trim();

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const target = list.find((t) => t.type === 'page' && t.url.includes(PORT));
  if (!target) throw new Error('no GUI target for port ' + PORT);
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.addEventListener('open', res);
    ws.addEventListener('error', rej);
  });
  let id = 0;
  const pending = new Map();
  const events = [];
  ws.addEventListener('message', (ev) => {
    let msg;
    try {
      msg = JSON.parse(ev.data);
    } catch {
      return;
    }
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
      return;
    }
    if (msg.method) events.push(msg);
  });
  const send = (method, params) =>
    new Promise((resolve, reject) => {
      const n = ++id;
      pending.set(n, (m) => (m.error ? reject(new Error(method + ': ' + JSON.stringify(m.error))) : resolve(m.result)));
      ws.send(JSON.stringify({ id: n, method, params }));
    });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) return { exception: r.exceptionDetails.exception?.description || r.exceptionDetails.text };
    return r.result ? r.result.value : r;
  };

  await send('Runtime.enable', {});
  await send('Log.enable', {});
  await send('Page.enable', {});
  await send('Page.reload', { ignoreCache: true });
  await new Promise((r) => setTimeout(r, 5000));

  const boot = await evaluate(`(() => {
    const b = window.__DSH_BOOT__;
    if (!b) return 'no __DSH_BOOT__';
    const s = JSON.stringify(b);
    return { keys: Object.keys(b).slice(0, 20), hasSlim: /opencode-slim/.test(s), len: s.length };
  })()`);
  console.log('BOOT', JSON.stringify(boot));

  const text = await evaluate(`document.body ? document.body.innerText.replace(/\\s+/g, ' ').slice(0, 400) : 'no body'`);
  console.log('BODY', JSON.stringify(text));

  const flow = await evaluate(`(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const log = [];
    const account = [...document.querySelectorAll('button')].find((x) => (x.getAttribute('aria-label') || '') === '账号菜单');
    log.push(['account', !!account]);
    if (!account) return log;
    account.click(); await wait(500);
    const settings = [...document.querySelectorAll('button,[role="menuitem"],a')].find((e) => /设置/.test((e.innerText || '').split('\\n')[0]));
    log.push(['settings', !!settings]);
    if (!settings) return log;
    settings.click(); await wait(1500);
    const nav = [...document.querySelectorAll('button,[role="menuitem"],a,[role="tab"]')].find((e) => (e.getAttribute('aria-label') || e.innerText || '').trim() === '智能体委派');
    log.push(['nav', !!nav]);
    if (!nav) return log;
    nav.click(); await wait(2000);
    const section = document.querySelector('.dsh-opencode-slim-settings');
    log.push(['section', !!section]);
    log.push(['triggers', document.querySelectorAll('.dsh-opencode-slim-trigger').length]);
    log.push(['text', section ? section.innerText.replace(/\\s+/g, ' ').slice(0, 240) : '']);
    return log;
  })()`);
  console.log('FLOW', JSON.stringify(flow));

  const lines = [];
  for (const e of events) {
    const p = e.params || {};
    if (e.method === 'Runtime.consoleAPICalled') {
      const t = (p.args || []).map((a) => a.value ?? a.description ?? a.type).join(' ');
      lines.push(`${p.type}: ${t.slice(0, 400)}`);
    } else if (e.method === 'Runtime.exceptionThrown') {
      const d = p.exceptionDetails || {};
      lines.push('EXC: ' + (d.exception?.description || d.text || '').slice(0, 600));
    } else if (e.method === 'Log.entryAdded') {
      lines.push(`log.${p.entry.level}: ${String(p.entry.text).slice(0, 500)}`);
    }
  }
  console.log('EVENTS\n' + (lines.slice(0, 30).join('\n') || '(none)'));
  ws.close();
})().catch((e) => {
  console.error('FAIL', e.message);
  process.exit(1);
});
