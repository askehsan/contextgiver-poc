# ContextGiver: how to run it (for judges)

**What it is:** two people talk on a normal browser call. While they talk, each person's AI agent works out
what the other person *meant* and shows it to the listener: first a one-line headline (about 1 second), then the
full explanation under **more**. The demo is a South African manager (Sifiso) and a Polish developer (Milosz)
during a shop outage: slang, jargon, "just now" and exact deadlines.

**Repository:** https://github.com/askehsan/contextgiver-poc

---

## Easiest: use our hosted link (nothing to install)

We run the app for you during judging. You only need **Google Chrome**, **two devices** (two laptops, or a
laptop and a phone), **headphones**, and two people.

**Link:** https://predict-moderate-utilize-miss.trycloudflare.com
(If it does not open, ask us for the current link: it changes whenever we restart it.)

1. Person 1 opens: `https://predict-moderate-utilize-miss.trycloudflare.com/?role=sifiso&room=judges`
2. Person 2 opens: `https://predict-moderate-utilize-miss.trycloudflare.com/?role=milosz&room=judges`
   (Or Person 1 clicks **Invite teammate** in the bottom bar and sends the copied link.)
3. Both click **Join the call** and allow the microphone. Within a few seconds you can hear each other.
4. Both tick **Context agent** in the bottom bar.
5. Talk. Say the four lines from the table in Option 1 below out loud (Person 1 is Sifiso, Person 2 is Milosz),
   or improvise: the topic is a crashed web shop. After each line, the *other* person sees a bold one-line
   headline in about a second, an amber warning when a misread is likely, and the details under **more**.
6. Optional: tick **Spoken translation** to hear a plain-language spoken version of each line.
   Milosz can set **I speak: auto** and switch to Polish.

Tips: if each role is already taken, choose another room name, for example `&room=judges2`
(both people must use the same one). Only one browser per role per room: a second one takes over.
**Transcript** in the bottom bar shows everything that happened.

---

## Run it yourself

You need **Node 18 or newer**, **git** and **Google Chrome**.

```bash
git clone https://github.com/askehsan/contextgiver-poc.git
cd contextgiver-poc
npm install
```

### Option 1: Quick look (2 minutes, no API keys, no microphone)

Runs with scripted agent answers, so nothing is sent to any AI service.

1. Start it:
   - Mac / Linux: `MOCK=1 npm start`
   - Windows: create a file `.env` with the line `MOCK=1`, then `npm start`
2. Open two Chrome windows side by side:
   - http://localhost:3000/?role=sifiso
   - http://localhost:3000/?role=milosz
3. In **both** windows tick **Context agent** (bottom bar).
4. Type these lines into the text box and press **Send**, each in the right window, in this order:

   | Window | Line |
   |---|---|
   | Milosz | `We have a memory leak. I need a rollback before 14:00.` |
   | Sifiso | `Ahh, lekker! Go for it, you're a star.` |
   | Milosz | `Can you inform the customers before 13:30?` |
   | Sifiso | `Ja, no stress, I'll message them just now.` |

5. Watch the *other* window after each line: a bold headline, an amber warning when a misread is likely
   (for example "'just now' means later, not now"), and the details under **more**.

Option 1 only knows these scripted lines.

---

### Option 2: Live voice call (real AI, two devices)

1. Copy `.env.example` to `.env` and fill in:
   - `ANTHROPIC_API_KEY`: Claude, the context agents
   - `ELEVENLABS_API_KEY`: speech to text
2. `npm start`
3. Browsers only allow the microphone over **https** (or on localhost). To reach the second device, start a
   tunnel in a second terminal:
   ```bash
   npx cloudflared tunnel --url http://localhost:3000
   ```
   It prints an address like `https://something.trycloudflare.com`.
4. Device 1 opens `https://<that address>/?role=sifiso`, device 2 opens `https://<that address>/?role=milosz`.
   **Use headphones on both devices.**
5. Both click **Join the call** and allow the microphone. When the status shows connected, you can hear each other.
6. Both tick **Context agent**. Now talk: say the lines from Option 1 out loud, or improvise
   (the call topic is a crashed web shop). Milosz should set **I speak: auto** if he switches to Polish.
7. Optional: tick **Spoken translation** to hear a plain-language spoken version of each line.

**If the voice does not connect within ~15 s** (strict office or hotel networks), the app falls back to short
delayed audio clips and still works. For a live call on such networks, add TURN relay keys to `.env`
(see the comments in `.env.example`) and restart.

**Transcript:** the **Transcript** link in the bottom bar shows every line, the agents' messages to each other,
and what each listener was shown.

---

### Automated check

```bash
npm test
```
Runs a two-person scripted call offline and prints `All checks passed`.
