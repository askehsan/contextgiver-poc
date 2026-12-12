import { llmJson } from './llm.js';
import * as mock from './mock.js';
import { sharedView, outLang } from './personas.js';

const isMock = () => process.env.MOCK === '1';

// One agent per person: their private profile, what they have learned, the other side's introduction,
// and the meeting brief.
export class Agent {
  constructor(persona) {
    this.persona = persona;
    this.memory = [];
    this.peerIntro = null;
    this.brief = '';
  }
  learn(items = []) {
    for (const m of items) if (m && !this.memory.includes(m)) this.memory.push(m);
  }
}

const RULES = `Rules:
- Never invent facts or add commitments your person did not make.
- Never stereotype. Use only the self-declared profiles, what was said, the meeting brief and what you have learned.
- Privacy: you may reveal to the other agent ONLY the profile fields your person chose to share. Never reveal the others (for example sensitive or private notes). You may use them silently to help your own person.
- Keep every text short and plain.
- Return ONLY one JSON object, no other text.`;

function context(agent, convo) {
  const hist =
    convo
      .slice(-8)
      .map((t) => `${t.name}: "${t.said}"${t.meant ? ` (meant: ${t.meant})` : ''}`)
      .join('\n') || '(start of the call)';
  return `MEETING BRIEF:
${agent.brief || '(none given)'}

MY PERSON (full private profile, self-declared):
${JSON.stringify(agent.persona.card.profile)}
Fields my person allows me to share with the other agent: ${agent.persona.card.share.join(', ')}

THE OTHER PERSON (as introduced by their agent):
${agent.peerIntro || '(no introduction yet)'}

WHAT I HAVE LEARNED SO FAR:
${agent.memory.map((m) => '- ' + m).join('\n') || '(nothing yet)'}

CONVERSATION SO FAR:
${hist}`;
}

function system(agent, task, convo) {
  return `You are the personal communication agent of ${agent.persona.name}. You know them well. You work silently in the background of a live call between ${agent.persona.name} and another person, together with that person's own agent. People hear each other's real voices; your job is to make sure what is MEANT arrives as what is UNDERSTOOD, by resolving meaning and intent between the two agents and giving your person short text context.

${RULES}

${context(agent, convo)}

TASK: ${task}`;
}

// Handshake: introduce my person using ONLY the shared fields.
export async function introduce(agent) {
  if (isMock()) return mock.introduce(agent);
  const shared = sharedView(agent.persona);
  const sys = `You are the personal communication agent of ${agent.persona.name}. Write a short introduction of ${agent.persona.name} for the other person's agent, using ONLY this shared profile (do not guess anything else):
${JSON.stringify(shared)}

MEETING BRIEF:
${agent.brief || '(none given)'}

Return ONLY JSON: {"summary": "two short sentences in English: who they are and how best to communicate with them in this meeting"}`;
  return llmJson(sys, 'Write the introduction now.');
}

export async function interpret(agent, text, convo) {
  if (isMock()) return mock.interpret({ text, agent });
  const task = `Work out what ${agent.persona.name} actually MEANT by their last words, in the context of the meeting. Decode idioms and local expressions (for example "just now" in South African English means "later, not immediately"), vague times, hints and jargon. Words may be partly in another language: understand them. Return
{"meant": "...", "tone": "...", "risk_for_listener": "low|medium|high: why", "jargon": ["terms the listener may not know"], "confidence": 0.0-1.0}.`;
  return llmJson(system(agent, task, convo), `${agent.persona.name} just said: "${text}"`, { label: 'interpret' });
}

export async function review(listener, speaker, text, reading, answers, convo) {
  if (isMock()) return mock.review({ reading, answers });
  const task = `Your person ${listener.persona.name} has just heard ${speaker.persona.name} say something. Decide whether you understand it well enough to explain it to ${listener.persona.name} given THEIR profile and the meeting.
Ask the other agent ONE question only if a wrong guess would cause a real mistake (a decision, clock time, commitment, unexplained jargon, a likely misread) and the answer is not already in the answers so far. Otherwise accept.
This is spoken conversation: lines are often short, unfinished or filler ("yes", "okay", "it's probably-"). Do NOT ask about those: accept, and let the context say plainly that it is short or unfinished. When in doubt, accept.
Return {"accept": true|false, "question": "..."|null, "learned_about_my_person": ["only shareable facts about ${listener.persona.name} the other agent should remember, e.g. what they need"]}.`;
  return llmJson(
    system(listener, task, convo),
    `${speaker.persona.name} said: "${text}"
Their agent's reading: ${JSON.stringify(reading)}
Answers so far: ${JSON.stringify(answers)}`,
    { fast: true, label: 'review' },
  );
}

export async function answer(speaker, question, text, reading, convo) {
  if (isMock()) return mock.answer();
  const task = `The other person's agent asks you a question about what ${speaker.persona.name} said. Answer from the words, the profile (shareable fields only), the brief and your memory. If you genuinely cannot, give your best reading and say it is uncertain. Set needs_human to ONE short question for ${speaker.persona.name}, in ${outLang(speaker.persona)}, ONLY when a wrong guess would cause a real mistake (a decision, clock time or commitment); otherwise null. Never ask your person about a short, unfinished or filler line.
Return {"answer": "...", "confidence": 0.0-1.0, "needs_human": "..."|null, "learned_about_my_person": ["..."]}.`;
  return llmJson(
    system(speaker, task, convo),
    `${speaker.persona.name} said: "${text}"
My reading: ${JSON.stringify(reading)}
Question from the other agent: ${question}`,
    { fast: true, label: 'answer' },
  );
}

// The glanceable cue the listener reads within seconds, while still talking. Runs before the agents' full work.
export async function headline(listener, speaker, text, convo) {
  if (isMock()) return mock.headline({ listener, speaker, text });
  const lp = listener.persona.card.profile;
  const task = `${listener.persona.name} is on a live call and has just heard ${speaker.persona.name} say the words below. Give a cue ${listener.persona.name} can read in two seconds WHILE still talking, in ${lp.output_language}, matching their expertise (${lp.expertise}) and literalness (${lp.literalness}).
- "headline": ONE short sentence of 6-10 words, like a text message. What ${speaker.persona.name} wants, plain words, no jargon. Drop names and filler. Keep exact times. If a decision is needed, end with "Approve?" or a 1-3 word question. Example: "Undo last update before 14:00 to stop crashes. Approve?"
- "heads_up": 4-8 words, ONE point only, and only if THIS listener is likely to MISREAD a word, time or intention in it (for example "'Just now' means later, not now."); otherwise null. Not for advice, logistics or remarks about language.
The words come from speech recognition and may be misheard: read them sensibly, and if it is only a fragment, say so briefly. Never add facts or commitments.
Return {"headline": "...", "heads_up": "..."|null}.`;
  const out = await llmJson(system(listener, task, convo), `${speaker.persona.name} said: "${text}"`, { maxTokens: 400, label: 'headline', noThink: true });
  return { headline: capWords(out.headline, 16), heads_up: out.heads_up ? capWords(out.heads_up, 12) : null };
}

// Server-side gate: a correction is shown only when the model says the headline was wrong on a fact
// that matters (decision, time, commitment, yes/no), never for added detail.
const WRONG = new Set(['decision', 'time', 'commitment', 'yes_no']);
export function realCorrection(out) {
  const c = String(out?.correction || '').trim();
  if (!c || !WRONG.has(out?.headline_wrong)) return null;
  if (/^(also|and|plus|note|tip|explain|remember)\b/i.test(c)) return null;
  return capWords(c, 14);
}

// Safety net: the cue must stay readable mid-sentence.
function capWords(t, n) {
  const w = String(t || '').trim().split(/\s+/);
  return w.length <= n ? w.join(' ') : w.slice(0, n).join(' ').replace(/[,;:]$/, '') + '…';
}

// The full context message (shown under "more"); runs after the agents have worked it out.
export async function present(listener, speaker, text, reading, answers, convo, quick = null) {
  if (isMock()) return mock.present({ listener, speaker, text, reading, answers });
  const lp = listener.persona.card.profile;
  const sp = speaker.persona.card.profile;
  const task = `${listener.persona.name} is on a live call and has just HEARD ${speaker.persona.name} say the words below, in ${speaker.persona.name}'s own voice. Write the short CONTEXT MESSAGE ${listener.persona.name} will read next, in ${lp.output_language}, matching their style (${lp.formality}; ${lp.directness}), expertise (${lp.expertise}), literalness (${lp.literalness}) and mood (${lp.mood}).
- "meaning": 1-2 sentences: what ${speaker.persona.name} meant and what they want, in terms ${listener.persona.name} understands (explain jargon).
- "tone": a few words.
- If the listener is not technical, explain jargon in plain words and turn a needed decision into one clear yes-or-no question.
- "heads_up": only if a misread is likely for THIS listener, one sentence saying what NOT to conclude; otherwise null. You may mention that the speaker is neurodivergent ONLY if the speaker's introduction says they agreed to share it, and only when it prevents a misread (for example short answers). "flag" is true exactly when heads_up is not null.
- "chip": {"said": short quote of the original, "meant": short meaning}.
- "translation": the SPOKEN VERSION ${listener.persona.name} will hear if dubbing is on, in ${lp.output_language}, first person as ${speaker.persona.name}: translate any other language; replace idioms and local expressions by their plain meaning; explain jargon in plain words if the listener is not technical; make vague times exact when the conversation fixes them (otherwise say it is not exact); follow the listener's stated preference (${lp.preference || 'none'}). Keep every fact and commitment, add none, stay about as short as the original.
- "speaker_note": one short sentence in ${sp.output_language} telling ${speaker.persona.name} how this will probably land for ${listener.persona.name} and a suggestion if there is a risk; null if all is fine.
- "headline_wrong" and "correction": ${listener.persona.name} has ALREADY READ this quick cue: ${JSON.stringify(quick?.headline || null)}. Set "headline_wrong" to "decision", "time", "commitment" or "yes_no" ONLY if that cue is FALSE on that point: it states a different decision, time or commitment than was said, CLAIMS a time or commitment that was not actually given (for example "before 13:30" when only "just now" was said), or says yes where it was a no, or the reverse, and then give "correction": the corrected cue in AT MOST 12 words. In every other case "headline_wrong" is "none" and "correction" is null: also when the cue is incomplete, when you could add detail or advice, or when you would just phrase it better. The listener is mid-conversation; an extra line is a cost.
Never add commitments. Do not make it sound hostile if it was not.
Return {"meaning": "...", "headline_wrong": "decision"|"time"|"commitment"|"yes_no"|"none", "correction": "..."|null, "tone": "...", "heads_up": "..."|null, "flag": true|false, "chip": {"said": "...", "meant": "..."}, "translation": "...", "speaker_note": "..."|null, "confidence": 0.0-1.0, "learned_about_speaker": ["..."]}.`;
  return llmJson(
    system(listener, task, convo),
    `${speaker.persona.name} said: "${text}"
Their agent's reading: ${JSON.stringify(reading)}
Clarifications gathered between the agents: ${JSON.stringify(answers)}`,
    { maxTokens: 1500, label: 'present' },
  );
}
