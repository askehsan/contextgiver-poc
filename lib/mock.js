// Offline stand-ins for the model, so the whole flow runs (and can be demoed) without any API.
// They only know the scripted Sifiso/Milosz incident scene; anything else passes through unchanged.
const LEAK = /memory leak|rollback/i;
const PRAISE = /lekker|you'?re a star/i;
const POLISH = /nowa wersja|zapycha/i;
const ASK_CUST = /inform the customers|13:30/i;
const JUSTNOW = /no stress|just now/i;

export function introduce(agent) {
  if (agent.persona.id === 'sifiso') {
    return {
      summary:
        'Sifiso works in customer service in Johannesburg. Warm, casual and expressive, uses South African expressions ("just now" means later, "eish" is frustration, "lekker" is great). Not technical: prefers friendly, simple language with no jargon.',
    };
  }
  return {
    summary:
      'Milosz works in IT in Krakow. Direct, very technical, short replies. Literal and explicit: needs exact times, no idioms, one topic at a time. He is autistic and has agreed to this being shared, so short answers are not a lack of enthusiasm.',
  };
}

export function interpret({ text }) {
  if (LEAK.test(text)) {
    return {
      meant: 'The shop is overloaded. IT must restore the old version before 14:00 and needs approval',
      tone: 'short, factual, urgent',
      risk_for_listener: 'medium: technical terms the listener may not know',
      jargon: ['memory leak', 'rollback'],
      confidence: 0.9,
    };
  }
  if (POLISH.test(text)) {
    return {
      meant: 'The fix takes about 10 minutes. The new shop version overloaded the server',
      tone: 'calm, factual',
      risk_for_listener: 'medium: part of it is in Polish',
      jargon: [],
      confidence: 0.85,
    };
  }
  if (ASK_CUST.test(text)) {
    return { meant: 'Asks Sifiso to tell the customers before 13:30', tone: 'direct, polite', risk_for_listener: 'low', jargon: [], confidence: 0.93 };
  }
  if (PRAISE.test(text)) {
    return {
      meant: 'Approves the rollback and is happy with the work',
      tone: 'warm, enthusiastic',
      risk_for_listener: 'medium: casual praise and idioms may be misread by a literal listener',
      jargon: [],
      confidence: 0.92,
    };
  }
  if (JUSTNOW.test(text)) {
    return {
      meant: 'Yes, will tell the customers soon ("just now" means later), before 13:30 as asked',
      tone: 'relaxed, reassuring',
      risk_for_listener: 'high: "just now" is vague and "no stress" may sound unserious',
      jargon: [],
      confidence: 0.9,
    };
  }
  return { meant: text, tone: 'neutral', risk_for_listener: 'low', jargon: [], confidence: 0.9 };
}

export function review({ reading, answers }) {
  if (!answers.length && reading.jargon?.length) {
    return {
      accept: false,
      question: 'What does this mean for customers, in plain words, and what decision is needed?',
      learned_about_my_person: ['Sifiso needs plain words and a clear yes-or-no question'],
    };
  }
  return { accept: true, question: null, learned_about_my_person: [] };
}

export function answer() {
  return {
    answer: 'The shop is overloaded and slow for customers. Going back to the previous version fixes it. A yes or no from Sifiso is needed.',
    confidence: 0.85,
    needs_human: null,
    learned_about_my_person: ['Milosz says "rollback" for going back to the previous version'],
  };
}

export function present({ listener, speaker, text, reading }) {
  const id = listener.persona.id;
  if (id === 'sifiso' && LEAK.test(text)) {
    return {
      meaning: 'Milosz found the problem and needs to restore the old version by 2 pm. Do you approve?',
      tone: 'short, factual, urgent',
      heads_up: "Milosz is neurodivergent, so short answers aren't rude.",
      flag: true,
      chip: { said: 'memory leak … rollback before 14:00', meant: 'found the cause; restore the old version by 2 pm' },
      translation: 'We found the problem. I need to go back to the old version of the shop before 2 pm. Do you approve?',
      speaker_note: 'Sifiso is not technical. Your agent turned "memory leak" and "rollback" into plain words and asked for a yes or no.',
      confidence: 0.9,
      learned_about_speaker: ['Milosz keeps answers short; it is not a lack of enthusiasm'],
    };
  }
  if (id === 'milosz' && PRAISE.test(text)) {
    return {
      meaning: 'Sifiso approves the rollback and is happy with your work.',
      tone: 'warm, enthusiastic',
      heads_up: '"You\'re a star" is sincere praise. A casual tone does not mean Sifiso is not serious.',
      flag: true,
      chip: { said: "Ahh, lekker! Go for it, you're a star", meant: 'approved; great work' },
      translation: 'Yes, I approve. You did good work.',
      speaker_note: 'Milosz takes words literally. Your agent turned "go for it" into a clear approval.',
      confidence: 0.92,
      learned_about_speaker: ['Sifiso praises openly and means it'],
    };
  }
  if (id === 'sifiso' && POLISH.test(text)) {
    return {
      meaning: 'The fix takes about 10 minutes. The new shop version overloaded the server.',
      tone: 'calm, factual',
      heads_up: null,
      flag: false,
      chip: { said: 'Nowa wersja sklepu zapycha pamięć serwera', meant: 'the new shop version overloaded the server' },
      translation: 'It takes about 10 minutes. The new shop version overloaded the server.',
      speaker_note: 'Sifiso will hear this in plain English.',
      confidence: 0.9,
      learned_about_speaker: ['Milosz switches to Polish when something is hard to explain in English'],
    };
  }
  if (id === 'sifiso' && ASK_CUST.test(text)) {
    return {
      meaning: 'Milosz asks you to tell the customers before 13:30 (half past one).',
      tone: 'direct, polite',
      heads_up: null,
      flag: false,
      chip: { said: 'Can you inform the customers before 13:30?', meant: 'tell the customers before half past one' },
      translation: 'Could you tell the customers before half past one?',
      speaker_note: 'Sifiso will hear 13:30 as "half past one".',
      confidence: 0.93,
      learned_about_speaker: [],
    };
  }
  if (id === 'milosz' && JUSTNOW.test(text)) {
    return {
      meaning: 'Sifiso says yes and will message the customers before 13:30.',
      tone: 'relaxed, reassuring',
      heads_up: '"Just now" means soon, not this second. "No stress" is reassurance, not a refusal.',
      flag: true,
      chip: { said: "no stress, I'll message them just now", meant: 'yes; will tell the customers before 13:30' },
      translation: 'Yes. I will inform the customers before 13:30.',
      speaker_note: 'Milosz needs exact times. Your agent turned "just now" into "before 13:30", the time he asked for.',
      confidence: 0.9,
      learned_about_speaker: ['Sifiso uses "just now" for later; confirm exact times'],
    };
  }
  return {
    meaning: `${speaker.persona.name} said: ${text}`,
    tone: 'neutral',
    heads_up: null,
    flag: false,
    chip: { said: text, meant: reading.meant },
    translation: text,
    speaker_note: null,
    confidence: reading.confidence,
    learned_about_speaker: [],
  };
}

// Quick cue for the listener: the first sentence of the full context, cut to 12 words.
// Short, hand-written cues for the scripted lines (offline demo); anything else uses the first sentence.
const HEADLINES = [
  [/okes just now/i, 'Sifiso will call the server team soon.', "'Just now' means later, not right now."],
  [/rollback before 14/i, 'Shop is crashing. Milosz wants to undo the update by 14:00. Approve?', "'Rollback' means going back to the previous version."],
  [/lekker|you're a star/i, 'Sifiso approves the rollback. Go ahead.', "'Lekker' means great. Casual, but a clear yes."],
  [/switch to Polish|zapycha/i, 'Fix takes 10 minutes. New shop version fills server memory.', null],
  [/customers before 13:30/i, 'Milosz asks: tell customers before 13:30. Can you?', '13:30 is an exact deadline.'],
  [/message them just now/i, 'Sifiso will message customers, but no exact time.', "'Just now' means later, not before 13:30 for sure."],
];
const firstSentence = (t) => String(t || '').split(/(?<=[.?!])\s/)[0];

export function headline({ listener, speaker, text }) {
  const hit = HEADLINES.find(([re]) => re.test(text));
  if (hit) return { headline: hit[1], heads_up: hit[2] };
  const full = present({ listener, speaker, text, reading: {} });
  return { headline: firstSentence(full.meaning), heads_up: full.heads_up ? firstSentence(full.heads_up) : null };
}
