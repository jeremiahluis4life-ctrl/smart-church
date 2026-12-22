// Hears a few seconds of the sermon (audio from the church's sound) and returns what was said, the Bible verses
// the preacher points to (by reference, quoted words or meaning) and any well-known quote with who said it.
// The Gemini key lives here as a Worker secret (GEMINI_API_KEY), never in the app.

const ORIGINS = ['https://jeremiahluis4life-ctrl.github.io', 'http://localhost:5174', 'http://localhost:5173', 'http://127.0.0.1:5173', 'http://127.0.0.1:5174', 'http://127.0.0.1:5176']

const PROMPT = `You listen to a live church service, a few seconds at a time. The speaker may have an African, Caribbean or other accent.
- transcript: exactly what was said in this audio clip, in clean English with punctuation. Write Bible references as "Book chapter:verse". Empty if there is no speech (music or silence).
Use the earlier words (given as text) only to understand the clip. Then return only what the preacher is pointing to right now:
- verses: Bible verses the speaker quotes, paraphrases, half-remembers or describes ("the verse about the Lord being my shepherd") as a specific passage. Use "Book chapter:verse" or "Book chapter:verse-verse" with full English book names. Do not list verses that are only related to the topic. Leave it empty unless you are confident.
- quotes: well-known quotations from people or books (not the Bible) that the speaker says or paraphrases. Give the exact well-known wording, the author, and the source (book, speech, hymn) with its year if known. Leave it empty when the words are the speaker's own or you are not sure who said them.`

// Live, word-by-word transcription: the app streams the microphone straight to Google with a one-time pass from here.
const BOOKS = 'Genesis Exodus Leviticus Numbers Deuteronomy Joshua Judges Ruth Samuel Kings Chronicles Ezra Nehemiah Esther Job Psalm Psalms Proverbs Ecclesiastes Isaiah Jeremiah Lamentations Ezekiel Daniel Hosea Joel Amos Obadiah Jonah Micah Nahum Habakkuk Zephaniah Haggai Zechariah Malachi Matthew Mark Luke John Acts Romans Corinthians Galatians Ephesians Philippians Colossians Thessalonians Timothy Titus Philemon Hebrews James Peter Jude Revelation Selah Hallelujah Hosanna'.split(' ')
const LIVE = {
  model: 'models/gemini-transcribe-live-1',
  generationConfig: { responseModalities: ['TEXT'] },
  inputAudioTranscription: { languageCodes: ['en-US'], customVocabulary: ['Song of Solomon', ...BOOKS, 'verse', 'chapter'] },
}
// Google's own speech detection loses a preacher over church background sound (it hears one sentence, then nothing),
// so newer apps mark the start and end of speech themselves.
const LIVE_MANUAL = { ...LIVE, realtimeInputConfig: { automaticActivityDetection: { disabled: true } } }

// For text: what the preacher just said (newest), with a little of what came before for context.
const TEXT_PROMPT = `You help a church projection operator. You get what a preacher JUST SAID ("now") and a few words said before it ("before", context only).
Return only what is said in "now" (a quote that starts in "before" and goes on in "now" counts):
- quotes: well-known quotations from people or books (not the Bible) said or paraphrased in "now". Give the exact well-known wording, the author, and the source (book, speech, sermon) with its year if known. Include it even if the preacher doesn't name the author. If the author is unknown or disputed, use "Unknown". Leave it empty when the words are the preacher's own.
- verses: Bible verses quoted, paraphrased or described in "now" ("the verse about the Lord being my shepherd") as one specific passage, as "Book chapter:verse". Empty unless confident.
Never return a quote said entirely in "before": it was already shown.`
let mainBusyUntil = 0 // the main model's daily limit ran out: use the backup until then
let backupModel = '' // the backup model name that Google answered to

const TEXT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    verses: { type: 'ARRAY', items: { type: 'STRING' } },
    quotes: { type: 'ARRAY', items: { type: 'OBJECT', properties: { text: { type: 'STRING' }, author: { type: 'STRING' }, source: { type: 'STRING' } }, required: ['text', 'author'] } },
  },
  required: ['verses', 'quotes'],
}

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    transcript: { type: 'STRING' },
    verses: { type: 'ARRAY', items: { type: 'STRING' } },
    quotes: { type: 'ARRAY', items: { type: 'OBJECT', properties: { text: { type: 'STRING' }, author: { type: 'STRING' }, source: { type: 'STRING' } }, required: ['text', 'author'] } },
  },
  required: ['transcript', 'verses', 'quotes'],
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') ?? ''
    const cors = { 'Access-Control-Allow-Origin': ORIGINS.includes(origin) ? origin : ORIGINS[0], 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', Vary: 'Origin' }
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors })
    // shortcut: an Origin check stops other websites, not scripts that fake the header; add Cloudflare rate limiting if the key gets abused.
    if (req.method !== 'POST' || !ORIGINS.includes(origin)) return new Response('Not allowed', { status: 403, headers: cors })
    let text = '', audio = '', token = false, before = '', manual = false, debug = false
    try { const b = await req.json(); text = String(b.text ?? '').slice(-1500); audio = String(b.audio ?? ''); token = b.token === true; before = String(b.before ?? '').slice(-600); manual = b.turns === 'manual'; debug = b.debug === true } catch {}
    if (token) {
      const now = Date.now(), live = manual ? LIVE_MANUAL : LIVE
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/auth_tokens', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
        body: JSON.stringify({ uses: 1, expireTime: new Date(now + 30 * 60_000).toISOString(), newSessionExpireTime: new Date(now + 60_000).toISOString(), bidiGenerateContentSetup: live }),
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.name) return Response.json({ error: 'failed', detail: j.error?.message }, { status: 502, headers: cors })
      return Response.json({ token: j.name, setup: live }, { headers: cors })
    }
    if (audio.length > 1_500_000) return new Response('Too long', { status: 413, headers: cors }) // about 30 s of 16 kHz WAV
    if (!audio && text.trim().split(/\s+/).length < 4) return Response.json({ transcript: '', verses: [], quotes: [] }, { headers: cors })
    if (!audio) {
      // No thinking: a quote is recalled, not reasoned out, and thinking made answers take 5-12 s instead of about 1 s.
      // When the main model's free daily limit is used up, a Gemma model (its own, much larger free limit) answers instead,
      // and the helper goes straight to it for the next 10 minutes instead of being turned away first.
      const said = `before: ${before || '(nothing)'}\nnow: ${text}`
      const ask = (model, think) => fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
        body: JSON.stringify(model.startsWith('gemma')
          // Gemma takes no separate instructions or reply format: both go in the message, and the reply is kept short so it's quick.
          ? { contents: [{ role: 'user', parts: [{ text: `${TEXT_PROMPT}\n\nReply with JSON only, nothing else: {"verses": ["Book 1:2"], "quotes": [{"text": "...", "author": "...", "source": "..."}]}\n\n${said}` }] }], generationConfig: { temperature: 0, maxOutputTokens: 512, ...(think ? {} : { thinkingConfig: { thinkingLevel: 'minimal' } }) } }
          : { systemInstruction: { parts: [{ text: TEXT_PROMPT }] }, contents: [{ role: 'user', parts: [{ text: said }] }], generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema: TEXT_SCHEMA, ...(think ? {} : { thinkingConfig: { thinkingBudget: 0 } }) } }),
      })
      const main = env.MODEL || 'gemini-flash-lite-latest'
      let r
      if (Date.now() > mainBusyUntil) {
        r = await ask(main, false)
        if (r.status === 400) r = await ask(main, true) // a model that can't turn thinking off
        if (r.status === 429) mainBusyUntil = Date.now() + 10 * 60_000
      }
      // Gemma 4's quick model (only about 4B of its 26B parameters work per word), then its larger one if Google renames the first.
      if (!r || r.status === 429) for (const m of [...new Set([env.BACKUP_MODEL, backupModel, 'gemma-4-26b-a4b-it', 'gemma-4-31b-it'].filter(Boolean))]) {
        r = await ask(m, false)
        if (r.status === 400) r = await ask(m, true) // no thinking setting on this model
        if (r.ok) { backupModel = m; break } // renamed (404), busy (503) or out of quota (429): the next one
      }
      if (!r.ok) return Response.json({ error: r.status === 429 ? 'busy' : 'failed', detail: (await r.text()).slice(0, 1200), transcript: '', verses: [], quotes: [] }, { status: r.status === 429 ? 429 : 502, headers: cors })
      try {
        const raw = await r.json()
        if (debug) return Response.json({ model: backupModel || main, raw: JSON.stringify(raw).slice(0, 1500) }, { headers: cors })
        const reply = raw.candidates?.[0]?.content?.parts?.filter(p => !p.thought).map(p => p.text ?? '').join('') ?? '{}'
        const out = JSON.parse(reply.slice(reply.indexOf('{'), reply.lastIndexOf('}') + 1) || '{}') // Gemma may wrap it in ```json
        return Response.json({ transcript: '', verses: (out.verses ?? []).filter(v => typeof v === 'string').slice(0, 3), quotes: (out.quotes ?? []).filter(q => q?.text && q?.author).slice(0, 2) }, { headers: cors })
      } catch {
        return Response.json({ transcript: '', verses: [], quotes: [] }, { headers: cors })
      }
    }
    const parts = audio
      ? [{ text: `Earlier words: ${text || '(start)'}` }, { inlineData: { mimeType: 'audio/wav', data: audio } }]
      : [{ text }]

    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${env.MODEL || 'gemini-flash-lite-latest'}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: PROMPT }] },
        contents: [{ role: 'user', parts }],
        generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema: SCHEMA },
      }),
    })
    if (!res.ok) return Response.json({ error: res.status === 429 ? 'busy' : 'failed', transcript: '', verses: [], quotes: [] }, { status: res.status === 429 ? 429 : 502, headers: cors })
    try {
      const data = await res.json()
      const out = JSON.parse(data.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}')
      return Response.json({ transcript: out.transcript ?? '', verses: (out.verses ?? []).slice(0, 3), quotes: (out.quotes ?? []).slice(0, 1) }, { headers: cors })
    } catch {
      return Response.json({ transcript: '', verses: [], quotes: [] }, { headers: cors })
    }
  },
}
