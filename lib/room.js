import { Agent, introduce, interpret, review, answer, present, headline, realCorrection } from './agents.js';
import { PERSONAS, otherRole, voiceFor } from './personas.js';
import { stt, tts, ttsEnabled } from './eleven.js';

const MAX_ROUNDS = 2; // agent-to-agent clarification rounds per line
const HUMAN_TIMEOUT_MS = 60000; // how long a question card stays open; it never holds up the agents (see followUp)
const ROLES = ['sifiso', 'milosz'];
const DEFAULT_BRIEF =
  'Urgent call between Sifiso (customer service) and Milosz (IT). The web shop has crashed again. Goal: agree on the fix and what to tell the customers. Time pressure: the fix has to be done before 14:00.';

// Fragments and filler (see Room.toAgents).
const FRAGMENT_HOLD_MS = 3500; // how long a short piece waits for the rest of the sentence
const FILLER = new Set(('yes yeah yep ja no nope ok okay right sure fine good great cool thanks thank you sorry hello hi hey ' +
  'uh um uhm hmm mhm ah ahh oh eh er erm so well alright all just like').split(' '));
const words = (t) => String(t).toLowerCase().replace(/[^\p{L}\p{N}\s'-]/gu, ' ').split(/\s+/).filter(Boolean);
const isFiller = (t) => words(t).every((w) => FILLER.has(w.replace(/-+$/, '')));
const isFragment = (t) => /(-|–|—|\.\.\.|…)\s*$/.test(String(t).trim()) || words(t).length <= 3;

const hhmmss = (t) => new Date(t).toLocaleTimeString('en-GB', { hour12: false });

export class Room {
  constructor(code) {
    this.code = code;
    this.clients = new Map(); // role -> ws
    this.ready = new Set(); // roles whose browser has the microphone and is in the call
    this.prefs = { sifiso: { dub: false, agents: false }, milosz: { dub: false, agents: false } };
    this.brief = DEFAULT_BRIEF;
    this.seq = 0;
    this.sttChain = Promise.resolve();
    this.log = []; // the transcript: survives "reset room" so nothing is lost
    this.startedAt = Date.now();
    this.reset(true);
  }

  reset(first = false) {
    this.agents = { sifiso: new Agent(PERSONAS.sifiso), milosz: new Agent(PERSONAS.milosz) };
    this.applyBrief();
    this.convo = [];
    this.introduced = false;
    this.pending = new Map();
    for (const h of Object.values(this.hold || {})) clearTimeout(h.timer);
    this.hold = {}; // role -> short pieces waiting to be merged
    this.queue = Promise.resolve();
    if (!first) this.record({ kind: 'system', text: '--- room reset: agents start fresh ---' });
  }
  applyBrief() {
    for (const a of Object.values(this.agents)) a.brief = this.brief;
  }
  record(entry) {
    this.log.push({ t: Date.now(), ...entry });
  }

  agentsActive() {
    return ROLES.every((r) => this.clients.has(r) && this.prefs[r].agents);
  }
  sendAgentsState() {
    this.broadcast({
      type: 'agents_state',
      sifiso: this.prefs.sifiso.agents,
      milosz: this.prefs.milosz.agents,
      active: this.agentsActive(),
    });
  }

  send(role, obj) {
    const ws = this.clients.get(role);
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
  }
  broadcast(obj) {
    for (const role of this.clients.keys()) this.send(role, obj);
  }
  status(text) {
    this.broadcast({ type: 'status', text });
  }
  agentMsg(from, to, kind, text, extra = {}) {
    this.record({ kind: 'agent', from, to, akind: kind, text });
    this.broadcast({ type: 'agent_msg', from, to, kind, text, ...extra });
  }
  sendMemory() {
    this.broadcast({
      type: 'memory',
      memory: { sifiso: this.agents.sifiso.memory, milosz: this.agents.milosz.memory },
    });
  }

  join(role, ws) {
    const old = this.clients.get(role);
    if (old && old !== ws) old.close(4000, 'replaced');
    this.clients.set(role, ws);
    this.ready.delete(role);
    this.record({ kind: 'system', text: `${PERSONAS[role].name} joined the call` });
    const p = PERSONAS[role];
    this.send(role, {
      type: 'hello',
      role,
      name: p.name,
      profile: p.card.profile,
      share: p.card.share,
      peer: { name: PERSONAS[otherRole(role)].name, role: otherRole(role) },
      brief: this.brief,
      mock: process.env.MOCK === '1',
      tts: ttsEnabled(),
    });
    this.presence();
    this.sendAgentsState();
    if (this.ready.has(otherRole(role))) this.send(role, { type: 'peer_ready' });
    this.maybeIntro();
  }
  leave(role, ws) {
    if (this.clients.get(role) === ws) {
      this.clients.delete(role);
      this.ready.delete(role);
      this.record({ kind: 'system', text: `${PERSONAS[role].name} left the call` });
      this.send(otherRole(role), { type: 'peer_left' });
    }
    this.presence();
    this.sendAgentsState();
  }
  presence() {
    this.broadcast({ type: 'presence', online: [...this.clients.keys()] });
  }

  enqueue(fn) {
    this.queue = this.queue.then(fn).catch((e) => {
      console.error(e);
      this.broadcast({ type: 'error', text: String(e.message || e) });
    });
  }

  // Handshake, once both agents are switched on: each agent introduces its person (shared fields only)
  // and both receive the meeting brief.
  maybeIntro() {
    if (this.introduced || !this.agentsActive()) return;
    this.introduced = true;
    this.enqueue(async () => {
      this.status('Agents are exchanging context about their people and the meeting…');
      this.agentMsg('room', 'both', 'brief', this.brief);
      for (const role of ROLES) {
        const other = otherRole(role);
        const intro = await introduce(this.agents[role]);
        this.agents[other].peerIntro = intro.summary;
        this.agentMsg(`agent_${role}`, `agent_${other}`, 'intro', intro.summary);
      }
      this.status('Agents are ready.');
    });
  }

  async handle(role, msg) {
    const other = otherRole(role);
    const dlog = (...a) => console.log(new Date().toISOString().slice(11, 19), `[${this.code}/${role}]`, ...a);
    if (msg.type === 'rtc') dlog('rtc relay', msg.data?.sdp ? `sdp:${msg.data.sdp.type}` : 'candidate', this.clients.has(other) ? '' : '(other not connected!)');
    else if (msg.type === 'audio') dlog('audio clip', Math.round((msg.data?.length || 0) * 0.75 / 1024) + 'KB', msg.mime, 'lang=' + msg.lang, msg.relay ? 'relay' : '');
    else if (['ready', 'prefs', 'text'].includes(msg.type)) dlog(msg.type, msg.type === 'text' ? JSON.stringify(msg.text) : msg.type === 'prefs' ? JSON.stringify({ agents: msg.agents, dub: msg.dub }) : '');
    switch (msg.type) {
      case 'diag':
        dlog('CLIENT', String(msg.text || '').slice(0, 500));
        break;
      case 'text':
        this.utter(role, String(msg.text || '').trim());
        break;
      case 'audio':
        // Speech-to-text runs in order, outside the analysis queue, so the transcript shows up fast.
        this.sttChain = this.sttChain
          .then(async () => {
            const lang = ['eng', 'pol', ''].includes(msg.lang) ? msg.lang : process.env.ELEVEN_STT_LANG || 'eng';
            const { text } = await stt(Buffer.from(msg.data, 'base64'), msg.mime || 'audio/webm', lang);
            dlog('stt ->', text ? JSON.stringify(text) : '(empty, line dropped)');
            this.utter(role, text, { audio: msg.data, mime: msg.mime, relay: !!msg.relay });
          })
          .catch((e) => { dlog('STT ERROR', String(e.message || e)); this.send(role, { type: 'error', text: String(e.message || e) }); });
        break;
      case 'human_answer': {
        // Not queued: the running analysis is waiting for this.
        const p = this.pending.get(msg.id);
        if (!p) break;
        this.pending.delete(msg.id);
        p.resolve(String(msg.text || '').trim());
        break;
      }
      case 'prefs': {
        const before = { ...this.prefs[role] };
        if (typeof msg.dub === 'boolean') this.prefs[role].dub = msg.dub;
        if (typeof msg.agents === 'boolean') this.prefs[role].agents = msg.agents;
        if (before.agents !== this.prefs[role].agents)
          this.record({ kind: 'system', text: `${PERSONAS[role].name} switched their context agent ${this.prefs[role].agents ? 'on' : 'off'}` });
        if (before.dub !== this.prefs[role].dub)
          this.record({ kind: 'system', text: `${PERSONAS[role].name} switched spoken translation ${this.prefs[role].dub ? 'on' : 'off'}` });
        this.sendAgentsState();
        this.maybeIntro();
        break;
      }
      case 'brief':
        this.brief = String(msg.text || '').slice(0, 600);
        this.applyBrief();
        this.record({ kind: 'system', text: `Meeting brief changed: ${this.brief}` });
        this.broadcast({ type: 'brief', text: this.brief });
        if (this.agentsActive()) this.agentMsg('room', 'both', 'brief', this.brief);
        break;
      case 'ready':
        this.ready.add(role);
        this.send(other, { type: 'peer_ready' });
        break;
      case 'rtc':
        this.send(other, { type: 'rtc', data: msg.data });
        break;
      case 'reset':
        this.reset();
        this.broadcast({ type: 'reset' });
        this.sendAgentsState();
        this.maybeIntro();
        break;
    }
  }

  askHuman(role, question) {
    const id = Math.random().toString(36).slice(2);
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        this.send(role, { type: 'ask_expired', id });
        resolve(null);
      }, HUMAN_TIMEOUT_MS);
      this.pending.set(id, {
        resolve: (t) => {
          clearTimeout(timer);
          resolve(t);
        },
      });
      this.send(role, { type: 'ask_human', id, question });
    });
  }

  // The person answered their agent's question after the context went out: pass the answer on as an update.
  async followUp(role, id, question, answerPromise) {
    const human = await answerPromise;
    if (!human) return;
    const other = otherRole(role);
    const sName = PERSONAS[role].name;
    this.record({ kind: 'human_answer', name: sName, text: human });
    this.convo.push({ role, name: sName, said: `(answering "${question}") ${human}`, meant: human });
    this.agentMsg(`agent_${role}`, `agent_${other}`, 'clarification', `${sName} answered "${question}": ${human}`);
    this.record({ kind: 'context_update', id, to: PERSONAS[other].name, text: `${sName} answered "${question}": ${human}` });
    this.send(other, { type: 'context_update', id, question, answer: human, name: sName });
  }

  // A person said something: show it right away; if both agents are on, let them work on the context.
  utter(role, text, extras = {}) {
    if (!text) return;
    const other = otherRole(role);
    const id = ++this.seq;
    const active = this.agentsActive();
    this.record({ kind: 'utter', id, role, name: PERSONAS[role].name, text, agents: active });
    this.send(role, { type: 'transcript', id, text, agents: active });
    if (!this.clients.has(other)) {
      this.send(role, { type: 'error', text: `${PERSONAS[other].name} has not joined yet.` });
      return;
    }
    this.send(other, {
      type: 'heard',
      id,
      from: role,
      name: PERSONAS[role].name,
      text,
      agents: active,
      audio: extras.relay ? extras.audio : null, // only in the clip-relay fallback; in a live call the voice travels peer to peer
      mime: extras.mime || null,
    });
    if (active) this.toAgents(role, text, id);
  }

  // Speech arrives in pieces. Short or unfinished pieces wait briefly and are merged with the same person's
  // next words, so the agents work on whole thoughts; pure filler ("yes", "okay", "uh") skips the agents.
  toAgents(role, text, id) {
    const h = (this.hold[role] ||= { texts: [], ids: [], timer: null });
    clearTimeout(h.timer);
    h.texts.push(text);
    h.ids.push(id);
    if (isFragment(text) && h.texts.length < 4) {
      h.timer = setTimeout(() => this.flushHold(role), FRAGMENT_HOLD_MS);
      return;
    }
    this.flushHold(role);
  }
  flushHold(role) {
    const h = this.hold[role];
    if (!h || !h.texts.length) return;
    clearTimeout(h.timer);
    const texts = h.texts.splice(0), ids = h.ids.splice(0);
    const text = texts.join(' ');
    const last = ids[ids.length - 1];
    const other = otherRole(role);
    // Earlier pieces: tell both screens they were merged into the last one.
    for (const pid of ids.slice(0, -1)) {
      this.send(other, { type: 'ctx_skip', id: pid, note: 'merged with the next line' });
      this.send(role, { type: 'landed', id: pid, note: 'Merged with your next words.', confidence: null });
    }
    if (isFiller(text)) {
      console.log(new Date().toISOString().slice(11, 19), `[${this.code}/${role}] filler, agents skipped:`, JSON.stringify(text));
      this.convo.push({ role, name: PERSONAS[role].name, said: text, meant: '(short reply, not analysed)' });
      this.record({ kind: 'system', text: `(short reply from ${PERSONAS[role].name}, no context needed: "${text}")` });
      this.send(other, { type: 'ctx_skip', id: last, note: 'short reply' });
      this.send(role, { type: 'landed', id: last, note: 'Short reply, no context needed.', confidence: null });
      return;
    }
    if (ids.length > 1) this.record({ kind: 'system', text: `(agents read ${ids.length} pieces from ${PERSONAS[role].name} as one line: "${text}")` });
    const entry = { role, name: PERSONAS[role].name, said: text, meant: null }; // in the conversation right away
    this.convo.push(entry);
    const quick = this.quickHeadline(role, text, last); // not queued: the listener gets a cue within seconds
    this.enqueue(() => this.analyze(role, text, last, entry, quick)); // the agents' full work, in order
  }

  // Glanceable cue for the listener (max ~12 words), before the agents' full work.
  async quickHeadline(role, text, id) {
    const other = otherRole(role);
    const t0 = Date.now();
    try {
      const q = await headline(this.agents[other], this.agents[role], text, this.convo);
      if (!q || !q.headline) return null;
      console.log(new Date().toISOString().slice(11, 19), `[${this.code}/${role}] headline for ${other} after ${Date.now() - t0}ms`);
      this.record({ kind: 'headline', id, to: PERSONAS[other].name, headline: q.headline, heads_up: q.heads_up || null });
      this.broadcast({ type: 'agent_msg', from: `agent_${other}`, to: other, kind: 'headline', text: q.headline + (q.heads_up ? `  (heads-up: ${q.heads_up})` : '') });
      this.send(other, { type: 'headline', id, headline: q.headline, heads_up: q.heads_up || null, flag: !!q.heads_up });
      return q;
    } catch (e) {
      console.error('headline failed:', e.message); // the full context still follows
      return null;
    }
  }

  async analyze(role, text, id, entry = null, quickP = null) {
    const other = otherRole(role);
    const speaker = this.agents[role];
    const listener = this.agents[other];
    const sName = speaker.persona.name;

    const reading = await interpret(speaker, text, this.convo);
    this.agentMsg(`agent_${role}`, `agent_${other}`, 'reading', `${reading.meant} (${reading.tone})`, {
      confidence: reading.confidence,
    });

    // Clarification loop: the listener's agent may ask, the speaker's agent answers or asks its human.
    const answers = [];
    let askedHuman = false;
    // Fast path: a confident reading with no jargon and no high misread risk needs no agent-to-agent check.
    const clear = (reading.confidence ?? 0) >= 0.8 && !(reading.jargon || []).length && !/^\s*high/i.test(reading.risk_for_listener || '');
    if (clear) console.log(new Date().toISOString().slice(11, 19), `[${this.code}/${role}] clear reading, review skipped`);
    for (let round = 0; !clear && round < MAX_ROUNDS; round++) {
      const rev = await review(listener, speaker, text, reading, answers, this.convo);
      speaker.learn(rev.learned_about_my_person);
      if (rev.accept || !rev.question) break;
      this.agentMsg(`agent_${other}`, `agent_${role}`, 'intent_check', rev.question);
      const ans = await answer(speaker, rev.question, text, reading, this.convo);
      listener.learn(ans.learned_about_my_person);
      let reply = ans.answer;
      if (ans.needs_human && !askedHuman) { // at most one question to the person per line
        askedHuman = true;
        this.agentMsg(`agent_${role}`, sName, 'escalate', ans.needs_human);
        // Non-blocking: the context goes out now with the agent's best answer; the person's answer follows as an update.
        this.followUp(role, id, ans.needs_human, this.askHuman(role, ans.needs_human));
        reply = `${ans.answer} (I have asked ${sName}; their answer will follow.)`;
      }
      answers.push({ question: rev.question, answer: reply, from: 'agent' });
      this.agentMsg(`agent_${role}`, `agent_${other}`, 'clarification', reply, {
        confidence: ans.confidence,
      });
    }

    const quick = await quickP;
    const out = await present(listener, speaker, text, reading, answers, this.convo, quick);
    listener.learn(out.learned_about_speaker);
    if (entry) entry.meant = reading.meant;
    else this.convo.push({ role, name: sName, said: text, meant: reading.meant });
    this.agentMsg(`agent_${other}`, other, 'context', out.meaning, { confidence: out.confidence });

    const dubbed = this.prefs[other].dub;
    const audio = dubbed ? await tts(out.translation, voiceFor(other)) : null;
    const correction = quick ? realCorrection(out) : null;
    if (out.correction && !correction) console.log(new Date().toISOString().slice(11, 19), `[${this.code}/${other}] correction dropped (${out.headline_wrong || 'no reason'}): ${out.correction}`);
    this.record({
      kind: 'context',
      id,
      to: PERSONAS[other].name,
      meaning: out.meaning,
      correction,
      tone: out.tone,
      heads_up: out.heads_up,
      chip: out.chip,
      spoken: dubbed ? out.translation : null,
      confidence: out.confidence,
    });
    this.send(other, {
      type: 'context',
      id,
      from: role,
      meaning: out.meaning,
      correction, // only when the headline was wrong on a decision, time, commitment or yes/no
      headline: !!quick,
      tone: out.tone,
      heads_up: out.heads_up,
      flag: !!out.flag,
      chip: out.chip,
      translation: out.translation,
      confidence: out.confidence,
      audio, // dubbed voice, only if the listener switched dubbing on
    });
    this.record({ kind: 'note', to: sName, note: out.speaker_note || 'This should land as you meant it.' });
    this.send(role, { type: 'landed', id, note: out.speaker_note, flag: !!out.flag, confidence: out.confidence });
    this.sendMemory();
  }

  // ---- transcript of the whole call, readable by humans or machines ----
  label(x) {
    if (String(x).startsWith('agent_')) return `${PERSONAS[x.slice(6)].name}'s agent`;
    if (x === 'room') return 'Meeting room';
    if (x === 'both') return 'both agents';
    return PERSONAS[x]?.name || x;
  }
  transcriptJSON() {
    return {
      room: this.code,
      started: new Date(this.startedAt).toISOString(),
      exported: new Date().toISOString(),
      brief: this.brief,
      entries: this.log.map((e) => ({ ...e, time: new Date(e.t).toISOString() })),
    };
  }
  transcriptText() {
    const out = [];
    out.push('ContextGiver transcript');
    out.push(`Room: ${this.code} · started ${hhmmss(this.startedAt)} · exported ${hhmmss(Date.now())}`);
    out.push(`Meeting brief: ${this.brief}`);
    out.push('');
    for (const e of this.log) {
      const t = `[${hhmmss(e.t)}]`;
      const pad = ' '.repeat(11);
      if (e.kind === 'system') out.push(`${t} ${e.text}`);
      else if (e.kind === 'utter') {
        out.push('');
        out.push(`${t} ${e.name}: "${e.text}"${e.agents ? '' : '   (agents off: words only)'}`);
      } else if (e.kind === 'agent') {
        const kind = e.akind.replace('_', ' ');
        out.push(`${pad}[agents] ${this.label(e.from)} → ${this.label(e.to)} (${kind}): ${e.text}`);
      } else if (e.kind === 'human_answer') out.push(`${pad}[answer] ${e.name}: ${e.text}`);
      else if (e.kind === 'headline') out.push(`${pad}[headline for ${e.to}] ${e.headline}${e.heads_up ? `  (heads-up: ${e.heads_up})` : ''}`);
      else if (e.kind === 'context') {
        if (e.correction) out.push(`${pad}[correction for ${e.to}] ${e.correction}`);
        out.push(`${pad}[context for ${e.to}] ${e.meaning}`);
        if (e.heads_up) out.push(`${pad}    heads-up: ${e.heads_up}`);
        if (e.chip) out.push(`${pad}    said: ${e.chip.said}  →  meant: ${e.chip.meant}`);
        out.push(`${pad}    tone: ${e.tone} · confidence ${Math.round((e.confidence ?? 0) * 100)}%`);
        if (e.spoken) out.push(`${pad}    spoken version: ${e.spoken}`);
      } else if (e.kind === 'context_update') out.push(`${pad}[update for ${e.to}] ${e.text}`);
      else if (e.kind === 'note') out.push(`${pad}[note to ${e.to}] ${e.note}`);
    }
    return out.join('\n') + '\n';
  }
}
