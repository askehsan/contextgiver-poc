// Offline end-to-end test: boots the server in MOCK mode, connects two clients and plays the demo script.
import { spawn } from 'child_process';
import WebSocket from 'ws';

const PORT = 3111;
const srv = spawn('node', ['server.js'], { env: { ...process.env, MOCK: '1', PORT }, stdio: 'inherit' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(800);

const log = { sifiso: [], milosz: [] };
function client(role) {
  const ws = new WebSocket(`ws://localhost:${PORT}/?room=t&role=${role}`);
  ws.on('message', (raw) => {
    const m = JSON.parse(raw);
    log[role].push(m);
    if (m.type === 'ask_human') ws.send(JSON.stringify({ type: 'human_answer', id: m.id, text: 'ok' }));
  });
  return ws;
}
const S = client('sifiso');
const M = client('milosz');
await sleep(600);
const say = (ws, text) => ws.send(JSON.stringify({ type: 'text', text }));

async function waitFor(role, pred, ms = 6000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const hit = log[role].find(pred);
    if (hit) return hit;
    await sleep(50);
  }
  throw new Error(`timeout waiting on ${role}`);
}
let failed = 0;
const check = (name, ok, extra = '') => { console.log(ok ? 'PASS' : 'FAIL', name, extra); if (!ok) failed++; };

// 0. profiles: private vs shared
const hello = log.milosz.find((m) => m.type === 'hello');
check('Milosz: autism is shared (explicit consent) but notes stay private', hello.share.includes('neurodivergence') && hello.share.includes('consent') && !hello.share.includes('notes'));
check('peer role known for the invite link', hello.peer.role === 'sifiso');
check('meeting brief delivered', /web shop/i.test(hello.brief));

// Part 1: agents off, words only
say(S, 'Sawubona, Milosz! Eish, the system crashed again, né? I\'ll phone the server okes just now.');
const h1 = await waitFor('milosz', (m) => m.type === 'heard');
check('Milosz hears Sifiso, agents off', h1.agents === false);
await sleep(700);
check('no context while agents are off', !log.milosz.some((m) => m.type === 'context'));
check('no agent dialogue while agents are off', !log.milosz.some((m) => m.type === 'agent_msg'));
say(M, 'Sorry? We have a memory leak. I need a rollback before 14:00.');
await waitFor('sifiso', (m) => m.type === 'heard');
await sleep(500);
check('still no context (Part 1)', !log.sifiso.some((m) => m.type === 'context'));

// Part 2: both switch agents on
S.send(JSON.stringify({ type: 'prefs', agents: true }));
await sleep(300);
check('one agent on is not enough', !log.sifiso.some((m) => m.type === 'agent_msg'));
M.send(JSON.stringify({ type: 'prefs', agents: true }));
await waitFor('sifiso', (m) => m.type === 'agent_msg' && m.kind === 'intro' && m.from === 'agent_milosz');
const intros = log.sifiso.filter((m) => m.type === 'agent_msg' && m.kind === 'intro');
check('both agents exchanged introductions', intros.length === 2);
check('Milosz intro mentions autism (consented)', /autistic/i.test(intros.find((i) => i.from === 'agent_milosz').text));
check('private notes never leak', !intros.some((i) => /angry customer|tired/i.test(i.text)));

// 4. Milosz speaks: Sifiso gets the plain meaning and a yes/no
const mark4 = log.sifiso.length;
say(M, 'We have a memory leak. I need a rollback before 14:00.');
const h4 = await waitFor('sifiso', (m) => m.type === 'heard' && log.sifiso.indexOf(m) >= mark4);
const c4 = await waitFor('sifiso', (m) => m.type === 'context' && m.id === h4.id);
check('Sifiso gets plain meaning and a question', /restore the old version/i.test(c4.meaning) && /approve\?/i.test(c4.meaning), c4.meaning);
check('heads-up: Milosz is neurodivergent, short answers not rude', /neurodivergent/i.test(c4.heads_up || '') && c4.flag);
const l4 = await waitFor('milosz', (m) => m.type === 'landed' && m.id === h4.id);
check('Milosz gets a how-it-landed note', /plain words/i.test(l4.note || ''), l4.note);
const kinds = log.sifiso.filter((m) => m.type === 'agent_msg').map((m) => m.kind);
check('agent dialogue: reading + intent_check + clarification, no escalation needed', ['reading', 'intent_check', 'clarification'].every((k) => kinds.includes(k)) && !kinds.includes('escalate'), kinds.join(','));

// 5. Sifiso approves with local expressions
const mark5 = log.milosz.length;
say(S, "Ahh, lekker! Go for it, you're a star.");
const h5 = await waitFor('milosz', (m) => m.type === 'heard' && log.milosz.indexOf(m) >= mark5);
const c5 = await waitFor('milosz', (m) => m.type === 'context' && m.id === h5.id);
check('Milosz is told Sifiso approves and is happy', /approves the rollback/i.test(c5.meaning) && /happy/i.test(c5.meaning), c5.meaning);
check('praise explained as sincere', /sincere/i.test(c5.heads_up || ''));

// Part 2b: spoken translation on for both
S.send(JSON.stringify({ type: 'prefs', dub: true }));
M.send(JSON.stringify({ type: 'prefs', dub: true }));
await sleep(200);
const mark6 = log.sifiso.length;
say(M, "It takes 10 minutes. The reason is hard to explain in English, I'll switch to Polish. Nowa wersja sklepu zapycha pamięć serwera.");
const h6 = await waitFor('sifiso', (m) => m.type === 'heard' && log.sifiso.indexOf(m) >= mark6);
const c6 = await waitFor('sifiso', (m) => m.type === 'context' && m.id === h6.id);
check('Polish line: spoken version in plain English', c6.translation === 'It takes about 10 minutes. The new shop version overloaded the server.', c6.translation);
const mark7 = log.sifiso.length;
say(M, 'Can you inform the customers before 13:30?');
const h7 = await waitFor('sifiso', (m) => m.type === 'heard' && log.sifiso.indexOf(m) >= mark7);
const c7 = await waitFor('sifiso', (m) => m.type === 'context' && m.id === h7.id);
check('time said the way Sifiso says it', /half past one/.test(c7.translation), c7.translation);
const mark8 = log.milosz.length;
say(S, "Ja, no stress, I'll message them just now.");
const h8 = await waitFor('milosz', (m) => m.type === 'heard' && log.milosz.indexOf(m) >= mark8);
const c8 = await waitFor('milosz', (m) => m.type === 'context' && m.id === h8.id);
check('vague time made exact for Milosz', c8.translation === 'Yes. I will inform the customers before 13:30.', c8.translation);

// memory, brief
const mem = [...log.sifiso].reverse().find((m) => m.type === 'memory');
check('agents learned something', mem && mem.memory.sifiso.length + mem.memory.milosz.length >= 3);

// transcript
const tr = await (await fetch(`http://localhost:${PORT}/transcript?room=t`)).text();
check('transcript has the words', tr.includes('Eish, the system crashed') && tr.includes('Nowa wersja sklepu'));
check('transcript has context and agent dialogue', tr.includes('[context for Sifiso]') && tr.includes('[agents]') && tr.includes('intent check'));
check('transcript marks agents-off lines', /agents off: words only/.test(tr));
check('transcript has spoken versions', tr.includes('spoken version: Yes. I will inform the customers before 13:30.'));
check('transcript never contains private notes', !/angry customer|tired after/i.test(tr));
const tj = await (await fetch(`http://localhost:${PORT}/transcript?room=t&format=json`)).json();
check('JSON transcript available', Array.isArray(tj.entries) && tj.entries.length > 10);

S.close(); M.close(); srv.kill();
console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
