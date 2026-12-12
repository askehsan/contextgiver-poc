# ContextGiver: a normal call with a context layer

A normal browser call between two people. In the background each person's agent (which knows
their profile) and the other person's agent exchange messages to work out what each line MEANT, and
the listener sees a short text message of context, meaning and intent every time they hear something.
The same layer could sit on a phone call, a meeting call or an in-person conversation; the browser call is the demo carrier.

## Run it
**Judges: start with [JUDGES.md](JUDGES.md)** (short step-by-step guide).

Requires Node 18+.

```bash
npm install
cp .env.example .env        # add ANTHROPIC_API_KEY and ELEVENLABS_API_KEY
npm start
```
Two devices, two roles:
- Device 1: `http://localhost:3000/?role=sifiso`
- Device 2: `…/?role=milosz`

Browsers only allow the microphone on `localhost` or HTTPS. For a second device use an HTTPS tunnel on the
server machine (`cloudflared tunnel --url http://localhost:3000` or `ngrok http 3000`) and open the
printed https address with `?role=sifiso` / `?role=milosz`. Use headphones.
Click "Join the call" in both tabs.

### A teammate joins as the other person
Open the app through your https tunnel link as one role, click **Invite teammate** (footer): it copies a link
for the other role in the same room. Your teammate opens it on their own device and joins. (Joining the same
role twice replaces the first browser.) `?agents=1` in the URL starts with the context agent already on. Audio goes peer to peer (WebRTC, Google STUN). If the audio link fails
(strict networks), reload both tabs with `&voice=clips`: voice then relays through the server as short clips.
For a live call across strict networks, configure a TURN relay in `.env` (Cloudflare `CF_TURN_KEY_ID` + `CF_TURN_API_TOKEN`,
or any provider via `TURN_URLS`, `TURN_USERNAME`, `TURN_CREDENTIAL`; see `.env.example`). The server prints `TURN relay: …` on start.
Add `&relay=1` to both links to force the relay and check it works.

## The demo script (Sifiso and Milosz)
Both footer switches start OFF. Part 1: play lines 1 to 3 with agents off (words only, nothing is explained).
Then **both people tick "Context agent"**: the handshake runs (introductions, meeting brief) and from the next line
every line gets a context message. Part 2b: both tick **"Spoken translation (dub)"** to hear the meaning-adapted
spoken version (plain English, exact times). The context agent must be on for dubbing.
The profile fields in `lib/personas.js` follow the three levels (culture, expertise, personal style). Milosz's
autism is shared only because his profile contains an explicit consent line.

## Transcripts
Footer: **Transcript** (opens in a new tab) and **download .txt**. Also `GET /transcript?room=demo` and
`&format=json`. It lists every spoken line with time, whether agents were on, the agent-to-agent dialogue, the
context message each listener got, the spoken version when dubbing was on, and the note the speaker got.
It survives "Reset room". Private profile fields are never written to it.

## Offline / fallback
`MOCK=1` (in `.env`; `npm run mock` fails on Windows) runs everything with scripted agent answers and no API calls
(type lines in the text box; no microphone needed). It only knows the Sifiso/Milosz incident script. `npm test`
runs an automated two-client test of the whole script, the toggles and the transcript.

## How a turn works
1. A speaks. Their voice reaches B live (WebRTC). A's browser also cuts the speech into utterances and sends
   each to the server, where ElevenLabs speech-to-text makes a transcript. B sees the words immediately.
2. A's agent works out what was meant. B's agent may ask A's agent a question (up to 3 rounds); if only A
   can answer, A's agent asks A (a small card appears).
3. B receives the context message: meaning, tone, a flagged heads-up if a misread is likely, and a
   said → meant chip. A receives a note on how it will probably land.
4. Optional: B ticks "Spoken translation (dub)" and hears a meaning-adapted spoken version in their language
   and style (ElevenLabs text-to-speech): translated, idioms and jargon made plain, vague times made exact.

## Where things are
- `server.js`: HTTP + WebSocket (one room per `?room=` code, default `demo`).
- `lib/room.js`: handshake, turn pipeline, clarification loop, call signaling relay.
- `lib/agents.js`: the prompts (introduce, interpret, review, answer, present) and agent memory.
- `lib/personas.js`: the two profiles. Each has a private profile and a `share` list: only shared fields reach the other agent.
- `lib/eleven.js`: ElevenLabs speech-to-text and text-to-speech.
- `lib/mock.js`: offline scripted responses.
- `public/index.html`: the whole UI. The meeting brief at the top is editable and goes to both agents.

## Check first
- Voices: set `ELEVEN_VOICE_SIFISO` / `ELEVEN_VOICE_MILOSZ` to voice IDs your account can use (only needed for dubbing).
- Models: `ELEVEN_STT_MODEL`, `ELEVEN_TTS_MODEL`, `LLM_MODEL` are env-configurable.
- Tune the voice-activity threshold in `startVAD` (`TH = 0.02`) if utterances are cut too early or never start.
- Run the demo scene 5-10 times with the real model and tune the prompts in `lib/agents.js`.
- Not built: video, accounts, persistence, more than two people.
