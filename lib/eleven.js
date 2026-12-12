// ElevenLabs: speech-to-text for each person's turn, text-to-speech for what an agent says.
const KEY = () => process.env.ELEVENLABS_API_KEY;

export const ttsEnabled = () => process.env.MOCK !== '1' && !!KEY();

// lang: ISO code such as 'eng' or 'pol'; empty means auto-detect (unreliable on short clips, so the app defaults to English).
export async function stt(buffer, mime = 'audio/webm', lang = '') {
  if (!KEY()) throw new Error('ELEVENLABS_API_KEY missing. Use the text box, or add the key to .env');
  const fd = new FormData();
  fd.append('model_id', process.env.ELEVEN_STT_MODEL || 'scribe_v1');
  fd.append('tag_audio_events', 'false'); // no [laughs], [music] ... tags
  if (lang) fd.append('language_code', lang);
  fd.append('file', new Blob([buffer], { type: mime }), 'turn.webm');
  const r = await fetch('https://api.elevenlabs.io/v1/speech-to-text', {
    method: 'POST',
    headers: { 'xi-api-key': KEY() },
    body: fd,
  });
  if (!r.ok) throw new Error(`Speech-to-text failed (${r.status}): ${await r.text()}`);
  const j = await r.json();
  // Safety net: drop any sound tags such as [laughing] or (applause) that still slip through.
  const text = (j.text || '').replace(/\[[^\]]{1,40}\]|\([^)]{1,40}\)/g, ' ').replace(/\s+/g, ' ').trim();
  return { text: /[\p{L}\p{N}]/u.test(text) ? text : '', lang: j.language_code };
}

// Returns base64 mp3, or null if TTS is unavailable (the UI still shows the text).
export async function tts(text, voiceId, tag) {
  if (!ttsEnabled() || !text) return null;
  const model = process.env.ELEVEN_TTS_MODEL || 'eleven_multilingual_v2';
  // Audio tags like [calm] only work on the v3 model; skip them elsewhere.
  const spoken = model.includes('v3') && tag ? `${tag} ${text}` : text;
  try {
    const r = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`,
      {
        method: 'POST',
        headers: { 'xi-api-key': KEY(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: spoken, model_id: model }),
      },
    );
    if (!r.ok) {
      console.error('TTS failed', r.status, await r.text());
      return null;
    }
    return Buffer.from(await r.arrayBuffer()).toString('base64');
  } catch (e) {
    console.error('TTS error', e.message);
    return null;
  }
}
