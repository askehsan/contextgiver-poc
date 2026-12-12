// Two self-declared ContextGiver profiles. Each has a full PRIVATE profile (only that person's own agent sees it)
// and a `share` list: the fields the owner allows their agent to reveal to the other agent.
// Three levels explain misunderstandings: culture, expertise, personal style. Nothing is assumed from nationality:
// every field comes from the person's own profile.
export const PERSONAS = {
  sifiso: {
    id: 'sifiso',
    name: 'Sifiso',
    voiceEnv: 'ELEVEN_VOICE_SIFISO',
    defaultVoice: '21m00Tcm4TlvDq8ikWAM', // premade voice "Rachel"; change in .env
    card: {
      profile: {
        languages: 'English (works in English)',
        output_language: 'English',
        // level 1: culture
        culture:
          'South African (Johannesburg): warm, relationship first. Local expressions: "shame" (sympathy), "eish" (frustration), "just now" (= later, not immediately), "lekker" (great), "né?" (right?)',
        // level 2: expertise
        role: 'Customer service department',
        expertise: 'not technical; thinks in customers and outcomes, not servers',
        // level 3: personal style
        directness: 'warm and friendly; builds the relationship before the point',
        formality: 'casual, enthusiastic, expressive; praises openly ("You\'re a star")',
        literalness: 'figurative: uses idioms and local expressions',
        neurodivergence: 'none declared',
        mood: 'upbeat, worried about customers',
        preference: 'Friendly and simple, please. No jargon.',
        notes: 'private: gets many angry customer calls when the shop is down',
      },
      share: ['languages', 'culture', 'role', 'expertise', 'directness', 'formality', 'literalness', 'mood', 'preference'],
    },
  },
  milosz: {
    id: 'milosz',
    name: 'Milosz',
    voiceEnv: 'ELEVEN_VOICE_MILOSZ',
    defaultVoice: 'pNInz6obpgDQGcFmaJgB', // premade voice "Adam"; change in .env
    card: {
      profile: {
        languages: 'English (works in English); Polish is his first language and he may switch to it when something is hard to explain',
        output_language: 'English',
        culture: 'Polish (Krakow): direct and to the point, little small talk',
        role: 'IT department',
        expertise: 'very technical; thinks in causes, logs and fixes ("memory leak", "rollback")',
        directness: 'direct; short replies',
        formality: 'low; no small talk',
        literalness: 'literal and explicit: needs exact times and facts; no idioms or hidden meaning',
        neurodivergence: 'autistic',
        consent: 'You may tell others that I am autistic, if it helps them understand me.',
        mood: 'focused, under time pressure',
        preference: 'Literal and explicit, please. Exact times, no idioms, one topic at a time.',
        notes: 'private: gets tired after long calls',
      },
      // neurodivergence is shared ONLY because Milosz gave explicit consent (see `consent`).
      share: ['languages', 'culture', 'role', 'expertise', 'directness', 'formality', 'literalness', 'neurodivergence', 'consent', 'mood', 'preference'],
    },
  },
};

export const otherRole = (role) => (role === 'sifiso' ? 'milosz' : 'sifiso');
export const voiceFor = (role) => process.env[PERSONAS[role].voiceEnv] || PERSONAS[role].defaultVoice;
export const outLang = (persona) => persona.card.profile.output_language;
export const sharedView = (persona) =>
  Object.fromEntries(
    persona.card.share.filter((k) => k in persona.card.profile).map((k) => [k, persona.card.profile[k]]),
  );
