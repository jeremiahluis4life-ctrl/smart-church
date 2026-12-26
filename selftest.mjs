// Parser self-check. Run: node selftest.mjs
import assert from 'node:assert'
import { readFileSync } from 'node:fs'
import { cantShow, videoLink } from './src/video.ts'
import { findLink } from './api.mjs'
import { nameCameras } from './src/camera.ts'
import { sortNets } from './api.mjs'
import net from 'node:net'
import { chunks, pack, reader, streamer, unpack } from './stream.mjs'
{ // streaming: what is written can be read back, in any size of pieces, also after 4.6 hours when the time gets longer
  assert.deepEqual(unpack(pack('connect', 1, { app: 'live2', ok: true }, null)), ['connect', 1, { app: 'live2', ok: true }, null])
  const got = [], read = reader((type, body) => got.push([type, body.length])), big = Buffer.alloc(10_000, 7)
  const all = Buffer.concat([chunks(2, 1, 0, 0, Buffer.from([0, 0, 16, 0])), chunks(6, 9, 1, 40, big), chunks(6, 9, 1, 0x1000000, big), chunks(4, 8, 1, 99, big.subarray(0, 5))])
  for (let i = 0; i < all.length; i += 777) read(all.subarray(i, i + 777))
  assert.deepEqual(got, [[9, 10_000], [9, 10_000], [8, 5]])
}
{ const v4 = address => [{ family: 'IPv4', internal: false, address }]; assert.deepEqual(sortNets({ 'vEthernet (WSL)': v4('172.30.0.1'), 'Ethernet 3': v4('172.20.10.2'), 'Wi-Fi 2': v4('192.168.1.5'), lo: [{ family: 'IPv4', internal: true, address: '127.0.0.1' }] }).map(n => n.ip), ['192.168.1.5', '172.20.10.2', '172.30.0.1']) }
assert.deepEqual(nameCameras([{ kind: 'videoinput', deviceId: 'a', label: 'HP HD Webcam (04f2:b5d5)' }, { kind: 'audioinput', deviceId: 'b', label: 'Mic' }, { kind: 'videoinput', deviceId: 'c', label: 'USB Video' }, { kind: 'videoinput', deviceId: 'd', label: 'USB Video' }]).map(c => c.name), ['HP HD Webcam', 'USB Video', 'USB Video 2'])
assert.deepEqual(nameCameras([{ kind: 'videoinput', deviceId: '', label: '' }]), [], 'names are hidden until a camera was allowed')
import { overParts, makeTitle, TITLE_BG, TITLE_MAX, titlePresets, describeTheme, formatDuration, importSongText, linesToText, lyricsToSlides, maskDuration, parseDuration, seedSongs, songSlides } from './src/data.ts'
import { apiVerses, BOOKS, CHAPTERS, findBooks, parseRef, passage, searchIn } from './src/bible.ts'
import { importBible } from './src/bibleImport.ts'
import { findMove, findQuoted, findLoose, findRefs, findSong } from './src/spot.ts'

{ // words over a camera: short ones stay whole, long ones lose no word and no part is a lonely scrap
  assert.deepEqual(overParts('Jesus wept.'), ['Jesus wept.'])
  assert.deepEqual(overParts('a\nb\nc\nd\ne\nf'), ['a\nb\nc', 'd\ne\nf'])
  const esther = 'Then were the king’s scribes called at that time in the third month, that is, the month Sivan, on the three and twentieth day thereof; and it was written according to all that Mordecai commanded unto the Jews, and to the lieutenants, and the deputies and rulers of the provinces which are from India unto Ethiopia, an hundred twenty and seven provinces, unto every province according to the writing thereof, and unto every people after their language, and to the Jews according to their writing, and according to their language.'
  const p = overParts(esther)
  assert.equal(p.join(' '), esther); assert.ok(p.length === 3 && p.every(x => x.length <= 240 && x.length > 60), p.map(x => x.length).join())
}
const grace = seedSongs[0].lyrics
assert.equal(lyricsToSlides(grace).length, 4)
assert.equal(lyricsToSlides(grace)[0].label, 'Verse 1')
assert.equal(lyricsToSlides(grace, { lines: 2 }).length, 8, 'reflow to 2 lines')
assert.equal(lyricsToSlides(grace, { lines: 1 }).length, 16, 'reflow to 1 line')

const well = seedSongs[2]
const arranged = lyricsToSlides(well.lyrics, { arrangement: 'V1 C V2 C V3 C' })
assert.deepEqual(arranged.map(s => s.label), ['Verse 1', 'Chorus', 'Verse 2', 'Chorus', 'Verse 3', 'Chorus'])
assert.equal(lyricsToSlides(well.lyrics, { arrangement: 'Verse 1, Chorus' }).length, 2, 'full-name arrangement')

const withFooter = songSlides(seedSongs[0], { copyright: 'first', ccliLicense: '12345' })
assert.match(withFooter[0].footer, /CCLI License #12345/)
assert.equal(withFooter[1].footer, undefined)

const imported = importSongText('x.txt', `My Song\n\nVerse 1\nLine a\nLine b\n\nChorus\nLine c\n\nCCLI Song # 7654321\nJane Writer\n© 2020 Some Music\nFor use solely with the SongSelect® Terms of Use.`)
assert.equal(imported.title, 'My Song')
assert.equal(imported.ccli, '7654321')
assert.equal(imported.author, 'Jane Writer')
assert.equal(imported.copyright, '2020 Some Music')
assert.deepEqual(lyricsToSlides(imported.lyrics).map(s => s.label), ['Verse 1', 'Chorus'])

// Full offline Bible
const kjv = JSON.parse(readFileSync('./public/bibles/KJV.json', 'utf8'))
const look = (q, per = 1) => { const r = parseRef(q); if (!r) return null; const ch = kjv.books.find(b => b.id === r.book.id).chapters[r.chapter - 1]; return ch ? passage(r, ch, 'KJV', per) : null }
assert.equal(kjv.books.length, 66)
assert.equal(look('john 3:16-17').slides.length, 2)
assert.match(look('jn 3:16').slides[0].text, /^For God so loved the world/)
assert.equal(look('john 3:16-17', 2).slides.length, 1, 'two verses per slide')
assert.equal(look('Psalms 23').slides.length, 6)
assert.equal(look('Psalm 23:4').title, 'Psalm 23:4')
assert.equal(look('1 Cor 13:4').title, '1 Corinthians 13:4')
assert.ok(look('Mark 1:1'), 'whole Bible, not a sample')
assert.equal(parseRef('nonsense'), null)
assert.deepEqual([parseRef('john 3 16'), parseRef('John 3 16-18'), parseRef('1 cor 13 4')].map(r => r && [r.book.name, r.chapter, r.from, r.to]), [['John', 3, 16, undefined], ['John', 3, 16, 18], ['1 Corinthians', 13, 4, undefined]])
assert.ok(searchIn(kjv, 'rejoice').length >= 50)
assert.deepEqual(BOOKS.map((b, i) => [b.id, CHAPTERS[i]]), BOOKS.map(b => [b.id, kjv.books.find(k => k.id === b.id).chapters.length]), 'chapter counts match KJV')
assert.deepEqual(findBooks('jo').list.map(b => b.name).slice(0, 4), ['Joshua', 'Job', 'Joel', 'Jonah'])
assert.equal(findBooks('1 cor').exact?.name, '1 Corinthians')
assert.equal(findBooks('john 3').list.length, 0)
assert.equal(searchIn(kjv, 'ab').length, 0)

// Countdown lengths
assert.equal(maskDuration('130'), '1:30')
assert.equal(maskDuration('1030'), '10:30')
assert.equal(maskDuration('13000'), '1:30:00')
assert.equal(parseDuration('1:30'), 90)
assert.equal(formatDuration(90), '1:30')
assert.equal(formatDuration(3600), '1:00:00')
// Bible file import
const osis = importBible('NKJV.xml', `<?xml version="1.0"?><osis><osisText><header><work><title>New King James Version</title></work></header>
<div type="book" osisID="John"><chapter osisID="John.3"><title>Born Again</title>
<verse osisID="John.3.16">For God so loved the world<note>Or only begotten</note> that He gave</verse>
<verse sID="John.3.17"/>For God did not send His Son &amp; more<verse eID="John.3.17"/></chapter></div>
<div type="book" osisID="1John"><chapter osisID="1John.4"><verse osisID="1John.4.8">God is love.</verse></chapter></div></osisText></osis>`)
assert.equal(osis.id, 'NKJV')
assert.equal(osis.name, 'New King James Version')
assert.equal(osis.books[0].id, 'JHN')
assert.equal(osis.books[0].chapters[2][15], 'For God so loved the world that He gave', 'notes skipped')
assert.equal(osis.books[0].chapters[2][16], 'For God did not send His Son & more', 'milestone verses + entities')
assert.equal(osis.books[1].id, '1JN')

const zef = importBible('amp.xml', `<XMLBIBLE biblename="Amplified"><BIBLEBOOK bnumber="19"><CHAPTER cnumber="23"><VERS vnumber="1">The Lord is my Shepherd</VERS><VERS vnumber="2">He lets me lie down</VERS></CHAPTER></BIBLEBOOK></XMLBIBLE>`)
assert.equal(zef.name, 'Amplified')
assert.equal(zef.books[0].id, 'PSA')
assert.deepEqual(zef.books[0].chapters[22], ['The Lord is my Shepherd', 'He lets me lie down'])

const usfx = importBible('My Bible.usfx', `<usfx><book id="ROM"><h>Romans</h><c id="8"/><p><v id="28"/>And we know<f>note</f> that all things<ve/></p></book></usfx>`)
assert.equal(usfx.books[0].chapters[7][27], 'And we know that all things')
assert.throws(() => importBible('x.xml', '<html><body>hi</body></html>'), /No verses/)

// API.Bible chapter JSON
const av = apiVerses([{ type: 'tag', name: 'para', items: [
  { type: 'tag', name: 'verse', items: [{ type: 'text', text: '16' }] },
  { type: 'text', text: 'For God so ', attrs: { verseId: 'JHN.3.16' } },
  { type: 'tag', name: 'char', items: [{ type: 'text', text: 'greatly loved ', attrs: { verseId: 'JHN.3.16' } }] },
  { type: 'text', text: 'Next verse.', attrs: { verseId: 'JHN.3.17' } }] }])
assert.equal(av[15], 'For God so greatly loved')
assert.equal(av[16], 'Next verse.')
{ // PDF lyrics: a big vertical gap starts a new verse, which becomes its own slide
  const L = (text, gap) => ({ text, h: 12, gap })
  const song = importSongText('x.pdf', linesToText([L('Grace Song', Infinity), L('Line one', 30), L('Line two', 14), L('Line three', 14), L('Line four', 14), L('Chorus line', 32), L('Chorus two', 14)]))
  assert.equal(song.title, 'Grace Song')
  assert.deepEqual(lyricsToSlides(song.lyrics).map(s => s.text), ['Line one\nLine two\nLine three\nLine four', 'Chorus line\nChorus two'])
}
assert.equal(describeTheme({ size: 'm', textSize: 6, color: '#ffffff', position: 'middle', font: 'sans' }), 'Large light text · middle')
assert.equal(describeTheme({ size: 's', color: '#1d1a14', position: 'lower', font: 'serif' }), 'Small dark text · lower third · classic font')
{ // The Message: a grouped verse id keeps its text, and 3:17 finds the 16–18 group
  const mv = apiVerses([{ type: 'text', text: 'For God loved.', attrs: { verseId: 'JHN.3.16-JHN.3.18' } }, { type: 'text', text: 'Next.', attrs: { verseId: 'JHN.3.19' } }])
  assert.equal(mv[15], 'For God loved.')
  const p = passage(parseRef('john 3:17'), mv, 'MSG')
  assert.equal(p.slides[0].label, 'John 3:16–18 MSG')
  assert.equal(passage(parseRef('john 3'), mv, 'MSG').slides.length, 2)
}
{ // Video links: each site's own player, silent at first; what can't be shown says why
  const src = u => videoLink(u)?.src ?? null
  for (const u of ['https://www.youtube.com/live/abcDEF12345?si=x', 'https://youtu.be/abcDEF12345?t=4', 'https://m.youtube.com/watch?app=desktop&v=abcDEF12345', 'https://youtube.com/shorts/abcDEF12345']) assert.match(src(u), /youtube\.com\/embed\/abcDEF12345\?.*mute=1.*controls=0/, u)
  assert.match(src('https://www.facebook.com/church/videos/123456/'), /facebook\.html\?v=https%3A%2F%2Fwww\.facebook\.com/)
  assert.match(src('https://www.facebook.com/watch/live/?v=123'), /facebook\.html/)
  assert.equal(src('https://example.com/?v=abcDEF12345'), null)
  assert.equal(cantShow('https://example.com/page'), null)
  assert.match(cantShow('https://www.tiktok.com/@a/live'), /YouTube or Facebook/)
  assert.match(cantShow('https://www.youtube.com/@church'), /press Share/)
  assert.doesNotThrow(() => cantShow('https://www.facebook.com/church'))
  // The lookup never leaves the video sites, even when one of them redirects elsewhere
  const asked = [], hop = to => async u => { asked.push(String(u)); return new Response(null, { status: 302, headers: { location: to } }) }
  assert.equal(await findLink('https://fb.watch/x/', hop('http://127.0.0.1:80/')), null)
  assert.equal(await findLink('https://evil.example/facebook.com', hop('https://a.b/')), null)
  assert.deepEqual(asked, ['https://fb.watch/x/'])
  const fb = async u => { u = String(u); return u.includes('/share/') ? new Response(null, { status: 302, headers: { location: 'https://web.facebook.com/reel/123/?rdid=x' } }) : new Response(u.includes('/plugins/') ? '<b>Video Unavailable</b>' : '<meta property="og:title" content="3K views &#xb7; 107 reactions | Sunday &amp; Friends | A Page">') }
  assert.deepEqual(await findLink('https://www.facebook.com/share/v/abc/', fb), { url: 'https://www.facebook.com/reel/123/', title: 'Sunday & Friends', picture: undefined, blocked: true, subtitles: false })
  assert.equal(videoLink('https://www.facebook.com/share/v/abc/'), null, 'a Share link must be looked up first')
}
assert.match(videoLink('https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv').src, /live_stream\?channel=UCabcdefghijklmnopqrstuv/)
{ // Titles: trimmed, capped, one title slide, every look has a background
  const t = makeTitle('  Opening Prayer ', 'calm', 'lower')
  assert.deepEqual([t.kind, t.title, t.themeId, t.slides.length], ['title', 'Opening Prayer', 'plain', 1])
  assert.deepEqual(t.slides[0], { kind: 'title', text: 'Opening Prayer', preset: 'calm', layout: 'lower' })
  assert.equal(makeTitle('x'.repeat(90), 'plain', 'full').title.length, TITLE_MAX)
  assert.ok(titlePresets.every(p => TITLE_BG[p.id]), 'a background for every preset')
}
// Live listening: spoken references and quoted verses
assert.deepEqual(findRefs('Jeremiah chapter 6 from verse 13 to 14. It says'), ['Jeremiah 6:13-14']) // a range said with "from"
assert.deepEqual(findRefs('Turn with me to John chapter three verse sixteen'), ['John 3:16'])
assert.deepEqual(findRefs('John three sixteen to eighteen'), ['John 3:16-18'])
assert.deepEqual(findRefs('Second Timothy 2:15 and Psalm chapter 23'), ['2 Timothy 2:15', 'Psalm 23'])
assert.deepEqual(findRefs('I will mark 5 people'), [], 'a bare everyday name and number is ordinary speech')
assert.deepEqual(findRefs('Open John 3.'), ['John 3'], 'asked for, a bare chapter counts')
assert.deepEqual(findRefs('Let us turn to Mark 5'), ['Mark 5'])
assert.deepEqual(findRefs('John 1.'), ['John 1'], 'a bare chapter said on its own counts')
assert.deepEqual(findRefs('Matthew 3'), ['Matthew 3'])
assert.deepEqual(findRefs('I will mark 5'), [], 'the verb, paused after')
assert.deepEqual(findRefs('open your Bibles to Genesis 2'), ['Genesis 2'])
assert.deepEqual(findMove('go to the next verse'), { step: 1 })
assert.deepEqual(findMove('now verse four'), { verse: 4, to: undefined })
assert.deepEqual(findMove('read verses 4 to 6'), { verse: 4, to: 6 })
assert.equal(findMove('let us pray'), undefined)
assert.deepEqual(findMove('Next.'), { step: 1 })
assert.deepEqual(findMove('Okay, go back please'), { step: -1 })
assert.deepEqual(findMove('go forward'), { step: 1 })
assert.deepEqual(findMove('next chapter'), { chapterStep: 1 })
assert.deepEqual(findMove('clear the screen'), { act: 'clear' })
assert.equal(findMove('next Sunday we will have a special service for the youth'), undefined)
assert.deepEqual(findRefs('turn to root chapter 1 verse 16'), ['Ruth 1:16'])
assert.equal(findQuoted('for God so loved the world that he gave his only begotten son', kjv), 'John 3:16')
assert.equal(findQuoted('we are going to the house of the people today', kjv), null)
{ // a verse asked for by name isn't replaced by a look-alike while it's being read
  const { keepsNamed, aboutScreen } = await import('./src/brain.ts'), named = { ref: 'Matthew 7:7', at: 100_000 }
  const keeps = (ref, text, at = 104_000, did) => keepsNamed(named, ref, { at, text, did })
  assert.ok(keeps('John 16:24', 'ask and ye shall receive that your joy may be full'))
  assert.ok(keeps('John 16:24', 'the scripture says ask and ye shall receive'))
  assert.ok(keeps('John 16:24', 'Matthew 7 verse 7 ask and you shall receive', 99_000, 'Matthew 7:7'), 'nor by the AI in the same breath')
  assert.ok(!keeps('Matthew 7:8', 'for everyone that asketh receiveth'), 'the next verse is fine')
  assert.ok(!keeps('John 16:24', 'and in John he says ask and ye shall receive'), 'another book by name')
  assert.ok(!keeps('John 11:35', 'take us to the part where Jesus wept'), 'a new request')
  assert.ok(!keeps('John 11:35', 'no not that one I meant where he cried'), 'a correction')
  assert.ok(!keeps('John 3:16', 'for God so loved the world', 116_000), 'later on')
  assert.ok(keeps('Luke 12:36', 'Matthew 7 verse 3 is it supposed to open it immediately or wait'))
  assert.ok(!aboutScreen('Stop it! stop doing that to yourself') && aboutScreen('abeg comot am') && aboutScreen('take that down'))
  assert.ok(!keepsNamed(undefined, 'John 3:16', { at: 1, text: 'x' }))
}
assert.equal(findLoose('though the fig tree does not bud and there are no grapes on the vines, though the olive crop fails and the fields produce no food', kjv), 'Habakkuk 3:17') // another version's words
assert.equal(findLoose('brethren, the fields are ready for harvest and the workers are few so we must go out and preach the gospel', kjv), null)
for (const [said, move] of [['the seventh verse', { verse: 7, to: undefined }], ['Then the 7th verse.', { verse: 7, to: undefined }], ['the twenty-first verse', { verse: 21, to: undefined }], ['the first verse', { verse: 1, to: undefined }], ['go to the third chapter', { chapter: 3 }], ['next one', { step: 1 }], ['the previous one', { step: -1 }], ['take it down', { act: 'clear' }], ['put it up', { act: 'show' }]]) assert.deepEqual(findMove(said), move, said)
for (const said of ['Stop it!', 'Enough.', 'Lord, remove it.', 'Close.', 'Show me.', 'You are starting a new chapter 3 in your life', 'our next scripture is found in the book that Paul wrote']) assert.equal(findMove(said), undefined, said)
for (const [said, ref] of [['go to Luke 3, the seventh verse', 'Luke 3:7'], ['Luke 3. Then the seventh verse', 'Luke 3:7'], ['the seventh verse of Luke chapter 3', 'Luke 3:7'], ['the third chapter of Luke', 'Luke 3'], ['verse 7 of chapter 3 of Luke', 'Luke 3:7'], ['verses 4 to 6 of Romans 8', 'Romans 8:4-6']]) assert.deepEqual(findRefs(said), [ref], said)
{ const luke = new Set(['Luke 12:36', 'Luke 12:37']) // ordinary words that happen to be in a verse the sermon expects
  assert.equal(findLoose('Matthew 7 verse 3. Is it supposed to open it immediately or wait?', kjv, luke), null)
  assert.equal(findLoose('like men who wait for their master to return from the wedding', kjv, luke), 'Luke 12:36') }
assert.equal(findMove('can we have the last verse of that chapter'), undefined, 'the last verse of a chapter is not "previous verse"')
{ // "John 3 verse 16. Please turn to Romans 8:28" said a moment ago holds no command; "John 3:16 next verse" does
  const { findRefsAt } = await import('./src/spot.ts'), rest = t => findMove(findRefsAt(t).filter(x => x.ref.includes(':')).at(-1)?.after ?? t)
  assert.ok(!rest('John chapter 3 verse 16. Please turn with me to Romans 8:28.')); assert.ok(!rest('Deuteronomy 6 verse 5, that you shall love. 1 Corinthians chapter 13 verse 4 that love is patient.'))
  assert.deepEqual(rest('John 3:16. Next verse.'), { step: 1 })
}
{ // The quick ear: acts once, at the right moment, on words that are still growing
  const { quickReader, mayGrow } = await import('./src/quick.ts'), wait = ms => new Promise(r => setTimeout(r, ms))
  const run = async (steps, len = 40) => { const out = [], read = quickReader(a => out.push(a.ref ?? JSON.stringify(a.move)), () => len); for (const x of steps) typeof x === 'number' ? await wait(x) : read(x.replace(/!$/, ''), x.endsWith('!')); return out }
  assert.ok(mayGrow(2, 39) && mayGrow(20, 39) && !mayGrow(16, 36) && !mayGrow(5, 12))
  assert.deepEqual(await run(['turn to Romans 8', 'turn to Romans 8:2', 40, 'turn to Romans 8:28', 'turn to Romans 8:28!']), ['Romans 8:28'], 'no wrong verse on the way')
  assert.deepEqual(await run(['John Chapter 3 verse', 'John Chapter 3 verse 16', 'John Chapter 3 verse 16 for God', 'John Chapter 3 verse 16 for God so!']), ['John 3:16'])
  assert.deepEqual(await run(['Paul wrote infest quarantines chapter 13 verse', 'Paul wrote infest quarantines chapter 13 verse for', 330]), [], 'a misheard book moves nothing')
  assert.deepEqual(await run(['Isaiah 53:5', 330, 'Isaiah 53:5!']), ['Isaiah 53:5'], 'settled')
  assert.deepEqual(await run(['1 Corinthians chapter 13 verse for that', '1 Corinthians chapter 13 verse for that love is!']), ['1 Corinthians 13:4'])
  assert.deepEqual(await run(['give me the next vers', 'give me the next verse', 'give me the next verse!', 'next verse', 'next verse!']), ['{"step":1}', '{"step":1}'], 'twice said, twice moved')
  assert.deepEqual(await run(['next', 'next Sunday we', 'next Sunday we will meet here!']), [], 'not a command')
  assert.deepEqual(await run(['next', 'next!']), ['{"step":1}'])
  assert.deepEqual(await run(['open John chapter 3', 550, 'open John chapter 3!', 'verse 16', 'verse 16!']), ['John 3', '{"verse":16}'])
  assert.deepEqual(await run(['John 3:16 next verse', 'John 3:16 next verse!']), ['John 3:16', '{"step":1}'])
  assert.deepEqual(await run(['a new chapter 3 in your life', 550, 'a new chapter 3 in your life!']), [])
}
{ // An earlier passage doesn't come back by itself
  const { comesBack } = await import('./src/brain.ts'), b = (words, up = 'Mark 5', ago = 6000) => comesBack(100_000 - ago, 'Luke 5:17', up, words, 100_000)
  assert.ok(b('Luke 5:17 the Bible tells us even as he taught anytime people go example mark five'))
  assert.ok(!b('let us go back to Luke 5:17')); assert.ok(!b('Luke 5:17', 'Luke 5')); assert.ok(!b('Luke 5:17', 'Mark 5', 20_000)); assert.ok(!comesBack(undefined, 'Luke 5:17', 'Mark 5', 'Luke 5:17'))
}
{ // The two ears together
  const { joinEars, misheardTeen } = await import('./src/quick.ts'), j = (g, q, n = 44) => joinEars(g, q, () => n)?.ref
  assert.equal(j('again unto Samuel at Shiloh. Mark', '12 verse 30'), 'Mark 12:30'); assert.equal(joinEars('Shiloh. Mark', '12 verse 30', () => 44).grow, true)
  assert.equal(j('from scriptures. 1 Samuel 3', 'for somewhere 3:21', 21), '1 Samuel 3:21')
  assert.equal(j('So Psalm 107 verse', "so is someone who's seven verse 17"), 'Psalm 107:17')
  assert.equal(j('In Luke chapter 5', '5:7'), undefined, 'seventeen heard as seven')
  assert.equal(j('Mark 12', '4 verse 30'), undefined); assert.equal(j('he told Mark about it', '12 verse 30'), undefined); assert.equal(j('John 3 verse 16', '3 verse 17'), undefined, 'complete already')
  assert.ok(misheardTeen('Luke 5:17', 'Luke 5:7') && misheardTeen('Romans 8:28', 'Romans 8:8') && !misheardTeen('Romans 8:28', 'Romans 8:2') && !misheardTeen('Luke 5:17', 'Luke 5:18') && !misheardTeen('Luke 5:17', 'Luke 6:7'))
  assert.equal(j('So Psalm', 'seven verse 17'), undefined, 'a hundred and seven heard as seven')
  assert.equal(j('Mark', '12 verse 60'), undefined, 'no such verse')
}
{ // The level the AI hears: quiet and dropping voices come up, silence doesn't, nothing clips
  const { LEVEL } = await import('./src/level.ts'); let Tap; const old = globalThis.AudioWorkletProcessor
  globalThis.AudioWorkletProcessor = class { port = { postMessage: () => {} } }; new Function('registerProcessor', LEVEL)((_, c) => { Tap = c }); globalThis.AudioWorkletProcessor = old
  const tap = new Tap(), rms = (loud, noise, s) => { let e = 0, n = 0, top = 0; for (let b = 0; b < s * 125; b++) { const on = b % 40 < 28, i = Float32Array.from({ length: 128 }, (_, k) => (on ? loud * Math.sin(k / 4 + b) : 0) + noise * (Math.random() - .5)), o = new Float32Array(128); tap.process([[i]], [[o]]); if (b > s * 125 - 125 && on) for (const x of o) { e += x * x; n++; top = Math.max(top, Math.abs(x)) } } return [Math.sqrt(e / n), top] }
  assert.ok(rms(0.5, 0.0005, 3)[0] > 0.2)
  assert.ok(rms(0.01, 0.0005, 3)[0] > 0.12, 'a voice that drops 50 times is back within 3 s')
  assert.ok(rms(0.9, 0.0005, 2)[1] <= 1, 'a shout is not clipped')
  assert.ok(rms(0, 0.002, 6)[0] < 0.08, 'an empty hall stays quiet')
}
{ // The AI brain: what gets asked, what gets cut, how answers are read
  const { cleanWords, plain, worthAsking, wordsKey, readRef, question } = await import('./src/brain.ts')
  assert.deepEqual(cleanWords('Not that one. जी, याद तो भी है।'), { bad: true, text: 'Not that one.' }, 'words in another script are cut')
  assert.deepEqual(cleanWords('Ẹ jẹ́ ká gbàdúrà, “amen”'), { bad: false, text: 'Ẹ jẹ́ ká gbàdúrà, “amen”' }, 'Yoruba accents stay')
  assert.equal(wordsKey('Verse five.'), wordsKey('verse 5'))
  for (const t of ['John 3:16', 'next verse', 'verse 5', 'Turn to Romans chapter 8 verse 28']) assert.ok(plain(t), t)
  for (const t of ['Let us go two verses down', 'I meant Second Peter', 'five', 'Psalm one nineteen, one oh five', 'Genesis 3']) assert.ok(worthAsking(t), t)
  for (const t of ['Amen', 'next verse', '']) assert.ok(!worthAsking(t), t)
  assert.equal(readRef('2 Peter 1:3-4').text, '2 Peter 1:3-4')
  assert.deepEqual([readRef('Genesis 3:last').text, readRef('Genesis 3:last').last], ['Genesis 3', true])
  assert.equal(readRef('the book of'), null)
  const t = { at: 100_000, text: 'verse 5', on: 'Genesis 3:1' }
  assert.deepEqual(question(t, [{ at: 1, text: 'old' }, { at: 97_000, text: 'Genesis 3', did: 'Genesis 3' }, t], ['Genesis 3'], 'KJV').before, [{ ago: 3, text: 'Genesis 3', did: 'Genesis 3' }], 'the last minute only, without itself')
}
{ // Following the sermon: expected verses are found from fewer words, and only when the words point to them
  const { readSermon } = await import('./src/brain.ts')
  const s = readSermon({ notes: 'The prodigal son', expect: ['Luke 15:11-24', 'Romans 8:28', 'nonsense', 'Genesis 3'] })
  assert.equal(s.expect.join(), 'Luke 15:11-24,Romans 8:28')
  assert.ok(s.verses.has('Luke 15:20') && s.verses.size === 15)
  const said = 'but while he was still a long way off his father saw him and ran and kissed'
  assert.equal(findLoose(said, kjv, s.verses), 'Luke 15:20')
  for (const t of ['I remember when my own father came to see me in school and he brought food for me', 'good morning church please greet the person beside you and tell them you look good', 'we love God and all things in our lives are for his glory'])
    assert.equal(findLoose(t, kjv, s.verses), null, t)
}
{ // Following the reader: a chapter moves on verse by verse, uploaded slides too, and ordinary talk moves nothing
  const { followReader, withoutFooters } = await import('./src/follow.ts')
  const psalm = kjv.books.find(b => b.id === 'PSA').chapters[22]
  const go = (text, slides, at = 0) => { let i = at, said = []; for (const w of text.split(/\s+/)) { said.push(w); const r = followReader(said.join(' '), slides, i); if (r.to !== undefined) { i = r.to; said = [] } } return i }
  assert.equal(go(psalm[0], psalm), 1, 'the end of verse 1 brings up verse 2')
  assert.equal(go(psalm.slice(0, 4).join(' '), psalm), 4)
  assert.equal(go('The Lord is my shepherd. What does that mean? It means someone is looking after you every day of your life', psalm), 0, 'stopping halfway to explain it stays on the verse')
  assert.equal(go('good morning everybody please find your seat and switch off your phone', psalm), 0)
  const deck = withoutFooters([['Our Goals', 'Open three new branches', 'Train every member of staff', 'Lagos Office 1'], ['The Budget', 'Forty million for equipment', 'Lagos Office 2'], ['Next Steps', 'Hire two managers by March', 'Lagos Office 3']])
  assert.ok(!deck.join().includes('Lagos Office'), 'a line on every page is a footer')
  assert.equal(go('our goals open three new branches train every member of staff', deck), 1)
  assert.equal(go(psalm[5], psalm, 5), 5, 'the last one stays up')
  // Readers don't go in order: skipping to the end, stopping early, jumping ahead, going back, and reading from another version
  const first = (i, n) => psalm[i].split(' ').slice(0, n).join(' '), last = (i, n) => psalm[i].split(' ').slice(-n).join(' ')
  assert.equal(go(`${first(3, 7)} ${last(3, 6)}`, psalm, 3), 4, 'the first words, then the end: next verse')
  assert.equal(go(`${first(1, 6)} ${first(4, 11)}`, psalm, 1), 4, 'jumps ahead')
  assert.equal(go(`${first(4, 6)} ${first(1, 10)}`, psalm, 4), 1, 'goes back')
  const web23 = JSON.parse(readFileSync('public/bibles/WEB.json', 'utf8')).books.find(b => b.id === 'PSA').chapters[22]
  assert.equal(followReader(web23[3], psalm, 3, [web23]).to, 4, 'read from another version')
}
{ // The helper: the app's memory reaches the AI, its answer comes back, and older apps still get their list
  const worker = (await import('./ai/worker.js')).default, real = globalThis.fetch
  let sent
  const call = async (body, reply) => {
    globalThis.fetch = async (_u, o) => { sent = JSON.parse(o.body); return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(reply) }] } }] }) }
    try { return await (await worker.fetch(new Request('http://x', { method: 'POST', headers: { Origin: 'http://localhost:5174' }, body: JSON.stringify(body) }), { GEMINI_API_KEY: 'k' })).json() } finally { globalThis.fetch = real }
  }
  assert.deepEqual(await call({ brain: { said: 'verse 5', on: 'Genesis 3:1', before: [{ ago: 3, text: 'Genesis 3', did: 'Genesis 3' }] } }, { action: 'open', ref: 'Genesis 3:5', sure: true }), { action: 'open', ref: 'Genesis 3:5', sure: true })
  assert.match(sent.contents[0].parts[0].text, /\[3 s ago\] Genesis 3 \(app showed: Genesis 3\)[^]*said: verse 5/)
  assert.deepEqual(await call({ text: 'the Lord is my shepherd I shall not want' }, { verses: ['Psalm 23:1'] }), { transcript: '', quotes: [], verses: ['Psalm 23:1'] })
}
{ // Sermons: words fill a part, a finished or edited part is left alone, and an answer that shortens the sermon isn't used
  const { addWords, tidied, clock, paragraphs, changes, places, spent, backAt } = await import('./src/sermon.ts')
  assert.ok(spent(['a 429 day', 'b 429 day']) && !spent(['a 429 day', 'b 503']) && !spent([]) && !spent())
  assert.equal(backAt(new Date('2026-12-26T15:42:00Z')), new Date('2026-12-27T08:00:00Z').toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })) // 9:00 in Nigeria
  let s = { id: 'a', at: 0, last: 0, title: '', parts: [], recs: [] }
  s = addWords(addWords(s, 'Praise the Lord.', 1), 'Turn to John 3.', 2)
  assert.deepEqual([s.parts, s.last], [[{ raw: 'Praise the Lord. Turn to John 3.' }], 2])
  s = addWords({ ...s, parts: [{ ...s.parts[0], text: 'Praise the Lord! Turn to John 3.' }] }, 'For God so loved', 3)
  assert.deepEqual(s.parts.map(p => p.raw), ['Praise the Lord. Turn to John 3.', 'For God so loved'])
  assert.equal(addWords({ ...s, parts: [{ raw: 'x'.repeat(3000) }] }, 'more', 4).parts.length, 2)
  const raw = 'and he said um he said unto them judge not that ye be not judged'
  assert.equal(tidied(raw, ' And he said unto them, “Judge not, that ye be not judged.” '), 'And he said unto them, “Judge not, that ye be not judged.”')
  assert.equal(tidied(raw, 'Jesus taught about judging.'), undefined); assert.equal(tidied(raw, undefined), undefined)
  const say = (list, wait) => list.reduce((x, w, i) => addWords(x, w, 1000 + i * wait), { id: 'a', at: 0, last: 0, title: '', parts: [], recs: [] }).parts[0].raw.split('\n\n').length
  const line = 'We are still holding what our brother did to us, and it is heavy on us today.'
  assert.equal(say([line, line], 6000), 1, 'talking on'); assert.equal(say([line, line, line], 12_000), 2, 'a pause'); assert.equal(say(Array(12).fill(line), 6500), 2, 'a long paragraph ends at a sentence')
  const marks = (x, y) => changes(x, y).map(b => ({ same: '', out: '-', in: '+' })[b.is] + b.t).join('|')
  assert.equal(marks('um the salmon is about is about faith today', 'The sermon is about faith today.\n\nẸ kú àárọ̀'), '-um|The|-salmon is about|+sermon|is about faith today.\n\n|+Ẹ kú àárọ̀')
  assert.equal(marks('god is good', 'God is good.'), 'God is good.'); assert.equal(marks('', 'a'), '+a'); assert.equal(marks('a', ''), '-a')
  assert.equal(places([{ raw: 'um the salmon is', text: 'The sermon is' }, { raw: 'as heard' }]), 2)
  const long = paragraphs(Array(20).fill(line).join(' ')).split('\n\n')
  assert.ok(long.length > 2 && long.every(p => p.endsWith('.') && p.length < 800)); assert.equal(long.join(' '), Array(20).fill(line).join(' '), 'no word lost')
  assert.deepEqual([clock(65), clock(3725)], ['1:05', '1:02:05'])
  const worker = (await import('./ai/worker.js')).default, real = globalThis.fetch, urls = []
  globalThis.fetch = async (u, o) => { urls.push(u + o.body); return Response.json({ candidates: [{ content: { parts: [{ text: '{"text":"Judge not."}' }] } }] }) }
  try {
    const r = await worker.fetch(new Request('http://x', { method: 'POST', headers: { Origin: 'http://localhost:5174' }, body: JSON.stringify({ clean: raw, before: 'Turn to Matthew 7.' }) }), { GEMINI_API_KEY: 'k' })
    assert.deepEqual(await r.json(), { text: 'Judge not.' }); assert.match(urls[0], /before: Turn to Matthew 7[^]*speech: and he said um/); assert.doesNotMatch(urls[0], /gemma/)
  } finally { globalThis.fetch = real }
}
console.log('ok')

// Hymnal: every hymn parses into slides, and a chorus repeats after each verse.
{
  const { hymns } = await import('./src/hymns.ts')
  assert.ok(hymns.length >= 60, `hymnal has ${hymns.length} hymns`)
  assert.equal(new Set(hymns.map(h => h.title)).size, hymns.length, 'hymn titles are unique')
  for (const h of hymns) {
    assert.ok(h.title && h.author, `title and author: ${h.title}`)
    const slides = lyricsToSlides(h.lyrics, { arrangement: h.arrangement })
    assert.ok(slides.length >= 1, `slides for ${h.title}`)
    assert.ok(!/^C:/m.test(h.lyrics), `chorus marker parsed in ${h.title}`)
  }
  const nb = hymns.find(h => h.title === 'Nothing but the Blood')
  assert.equal(nb.arrangement, 'V1 C V2 C V3 C V4 C')
  assert.equal(lyricsToSlides(nb.lyrics, { arrangement: nb.arrangement }).length, 8)
  for (const s of seedSongs.filter(x => x.copyright === 'Public Domain')) assert.equal(hymns.filter(h => h.title === s.title).length, 1, `seed song ${s.title} once in the hymnal`)
}
console.log('hymnal ok')

{ // The helper goes to the next model when one's free limit is used up, and leaves that one alone for a while
  const worker = (await import('./ai/worker.js')).default, real = globalThis.fetch, asked = []
  globalThis.fetch = async u => { const m = /models\/([^:]+)/.exec(u)[1]; asked.push(m); return m === 'gemini-3.1-flash-lite' ? new Response('{"quotaId":"GenerateRequestsPerDayPerProject"}', { status: 429 }) : Response.json({ candidates: [{ content: { parts: [{ text: '{"action":"clear"}' }] } }] }) }
  const go = async () => (await worker.fetch(new Request('http://x', { method: 'POST', headers: { Origin: 'http://localhost:5174' }, body: JSON.stringify({ brain: { said: 'clear the screen' } }) }), { GEMINI_API_KEY: 'k' })).json()
  try { assert.equal((await go()).action, 'clear'); assert.equal((await go()).action, 'clear') } finally { globalThis.fetch = real }
  assert.deepEqual(asked, ['gemini-3.1-flash-lite', 'gemini-flash-lite-latest', 'gemini-flash-lite-latest'])
  // A model that hangs doesn't hold up the answer, and when every Gemini hangs the backup still answers
  let hung = 0
  const slow = hang => async (u, o) => (hang.some(h => u.includes(h)) && (hang[0] === 'gemini' || !hung++) ? new Promise((_, no) => o.signal.addEventListener('abort', () => no(new Error('late')))) : Response.json({ candidates: [{ content: { parts: [{ text: '{"action":"clear"}' }] } }] }))
  const timed = async hang => { globalThis.fetch = slow(hang); const t = Date.now(), alive = setInterval(() => {}, 100); try { return { out: await go(), ms: Date.now() - t } } finally { clearInterval(alive); globalThis.fetch = real } }
  const one = await timed(['gemini-flash-lite-latest']), all = await timed(['gemini'])
  assert.ok(one.out.action === 'clear' && one.ms < 2000, `a second try answers: ${one.ms} ms`)
  assert.ok(all.out.action === 'clear' && all.ms < 4000, `backup answers: ${all.ms} ms`)
}
{ // The transcriber is told the names in the lineup, the slides and the talk
  const { names } = await import('./src/brain.ts')
  const got = names({ id: 'a', kind: 'pdf', title: 'x', index: 0, slides: ['We edit worker.js with Precious in Port Harcourt', 'COVID-19 in Lagos'], lineup: [] })
  assert.deepEqual(got, ['worker.js', 'Precious', 'Port', 'Harcourt', 'COVID-19', 'Lagos'])
}
// Live relay: with two presenters, a stale resend must not replace a newer change.
{
  const { createServer } = await import('node:http')
  const { api } = await import('./api.mjs')
  const srv = createServer((req, res) => api(req, res, 0)).listen(0, '127.0.0.1')
  await new Promise(r => srv.once('listening', r))
  const base = `http://127.0.0.1:${srv.address().port}/api/live`
  const post = body => fetch(base, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const events = await fetch(base.replace('live', 'events'))
  await post({ title: 'new', changedAt: 2 })
  await post({ title: 'old', changedAt: 1 })
  const reader = events.body.getReader(); let text = ''
  while (!/"new"/.test(text) || !/live/.test(text)) text += new TextDecoder().decode((await reader.read()).value)
  await post({ title: 'after', changedAt: 3 })
  while (!/"after"/.test(text)) text += new TextDecoder().decode((await reader.read()).value)
  assert.ok(!/"old"/.test(text), 'stale presenter resend ignored')
  assert.ok(Math.abs(Date.now() - +/"now":(\d+)/.exec(text)?.[1]) < 5000, 'the relay sends its own time, for devices whose clock is wrong')
  { // a second computer asks for a picture: the presenter is asked once, and only then may it hand it over
    const url = base.replace('live', 'media?id=pic1'), give = (h = { 'x-smat': '1' }) => fetch(url, { method: 'POST', headers: { 'content-type': 'image/png', ...h }, body: 'abcdef' })
    assert.equal((await give()).status, 403, 'nobody asked for it')
    const waiting = fetch(url), more = fetch(url, { headers: { range: 'bytes=2-3' } })
    while (!/event: want\ndata: {"id":"pic1"}/.test(text)) text += new TextDecoder().decode((await reader.read()).value)
    assert.equal((await give({})).status, 403, 'another website can’t')
    assert.equal((await give()).status, 200)
    assert.equal(await (await waiting).text(), 'abcdef')
    const part = await more; assert.equal(part.status, 206); assert.equal(await part.text(), 'cd')
    assert.equal((await fetch(base.replace('live', 'media?id=../x'))).status, 400)
  }
  reader.cancel(); srv.close()
  console.log('relay ok')
}

{ const { parseRef, passage } = await import('./src/bible.ts'); const v = Array.from({ length: 33 }, (_, i) => `v${i + 1}`)
  assert.equal(passage(parseRef('Proverbs 1:35'), v, 'KJV'), null, 'a verse past the end shows nothing')
  assert.equal(passage(parseRef('Proverbs 1:33'), v, 'KJV').slides.length, 1) }

{ const grace = [{ key: 'ag', slides: ['Amazing grace! How sweet the sound\nThat saved a wretch like me!\nI once was lost, but now am found;\nWas blind, but now I see.', '’Twas grace that taught my heart to fear,\nAnd grace my fears relieved;\nHow precious did that grace appear\nThe hour I first believed.'] }, { key: 'other', slides: ['Holy, holy, holy! Lord God Almighty!\nEarly in the morning our song shall rise to Thee'] }]
  assert.deepEqual(findSong('amazing grace how sweet the sound', grace), { key: 'ag', index: 0, end: false }, 'sung words find the song')
  assert.deepEqual(findSong('i once was lost but now am found was blind but now i see', grace, { key: 'ag', index: 0 }), { key: 'ag', index: 0, end: true }, 'last line sung: ready for the next slide')
  assert.deepEqual(findSong('twas grace that taught my heart to fear', grace, { key: 'ag', index: 0 })?.index, 1)
  assert.equal(findSong('the grace of God is amazing church', grace), undefined, 'a sermon line is not a song')
  const ch = 'Trust and obey\nfor there is no other way\nto be happy in Jesus\nbut to trust and obey'
  const obey = [{ key: 'to', slides: ['When we walk with the Lord\nand with all who will trust and obey', ch, 'Not a burden we bear\nbut is blest if we trust and obey', ch] }]
  assert.equal(findSong('happy in Jesus but to trust and obey not', obey, { key: 'to', index: 2 })?.index, 1, 'a chorus line heard as the next verse starts is the chorus just left, not the next one') }

{ const { screenProblem } = await import('./src/screens.ts')
  const own = { label: 'Laptop', isPrimary: true, width: 1920, height: 1080 }, epson = { label: 'EPSON PJ', isPrimary: false, width: 1920, height: 1080 }, drops = []
  assert.equal(screenProblem([own], [own], drops, 0), undefined, 'one screen all along is no problem')
  assert.match(screenProblem([own, epson], [own], drops, 1000), /^Projector disconnected\nCheck that EPSON PJ/)
  assert.equal(screenProblem([own], [own, epson], drops, 5000), '', 'back: the warning goes')
  assert.match(screenProblem([own, epson], [own], drops, 9000), /keeps cutting out/)
  assert.equal(screenProblem([own], [own, epson], drops, 12_000), undefined, 'a loose cable stays reported when it comes back')
  assert.match(screenProblem([own, epson], [own], drops, 400_000), /^Projector disconnected/, 'old drops are forgotten')
  assert.match(screenProblem([own], [own, { ...epson, width: 640, height: 480 }], [], 0), /640 × 480/) }

{ const { keepOnProjector } = await import('./electron/projector.mjs')
  const { EventEmitter } = await import('node:events')
  const tick = () => new Promise(r => setTimeout(r, 5))
  const main = { id: 1, bounds: { x: 0 } }, proj = { id: 2, bounds: { x: 1920 } }
  let all = [main, proj]
  const screen = Object.assign(new EventEmitter(), { getAllDisplays: () => all, getPrimaryDisplay: () => main, getDisplayMatching: b => all.find(d => d.bounds.x === b.x) ?? main })
  const w = Object.assign(new EventEmitter(), { b: proj.bounds, full: true, min: false, isDestroyed: () => false, isMinimized: () => w.min, isFullScreen: () => w.full, getBounds: () => w.b, setBounds: b => { w.b = b }, setFullScreen: f => { w.full = f; w.emit(f ? 'enter-full-screen' : 'leave-full-screen') }, minimize: () => { w.min = true }, restore: () => { w.min = false } })
  keepOnProjector(screen, 0)(w); await tick()
  all = [main]; w.b = main.bounds; w.emit('moved'); screen.emit('display-removed', {}, proj); await tick()
  assert.ok(w.min, 'cable out: the projector window is put away, not over the operator')
  all = [main, { id: 9, bounds: { x: 1920 } }]; screen.emit('display-added', {}, all[1]); await tick()
  assert.deepEqual([w.min, w.full, w.b.x], [false, true, 1920], 'cable back: it goes up on the projector again') }

{ const P = await import('./src/plan.ts')
  const at = (m, d, h = 12) => new Date(2027, m - 1, d, h).getTime(), u = { plan: 'premium', since: at(1, 31), from: at(1, 31), ai: 0, extra: 0, cleaned: ['a'] }
  assert.equal(P.ACTIVE, false, 'plans stay off until the user says activate')
  assert.ok(P.allowed('report') && P.ask('ai') && P.canListen() && P.fits(9e12, 9e12), 'off: nothing is locked or limited')
  assert.deepEqual(P.month(at(1, 31), at(2, 10)), [new Date(2027, 0, 31).getTime(), new Date(2027, 1, 28).getTime()], 'the 31st in a short month is its last day')
  assert.equal(P.month(at(1, 31), at(3, 5))[1], new Date(2027, 2, 31).getTime(), 'and it goes back to the 31st')
  assert.equal(P.upToDate({ ...u, ai: 500 }, at(2, 27)).ai, 500)
  assert.deepEqual([P.upToDate({ ...u, ai: 500, extra: 60 }, at(3, 1)).ai, P.upToDate({ ...u, ai: 500, extra: 60 }, at(3, 1)).extra], [0, 60], 'a new month: hours come back, bought ones stay')
  const t = { ...u, plan: 'trial', trial: at(3, 7, 9), from: at(3, 7, 9), ai: 120 }
  assert.ok(P.mustStop(t) && P.minutesLeft(P.upToDate(t, at(3, 8, 7))) === 120, 'trial: stops at two hours, back the next day')
  assert.equal(P.upToDate(t, at(3, 9, 23)).plan, 'trial'); assert.equal(P.upToDate(t, at(3, 10, 0)).plan, 'free', 'Sunday, Monday, Tuesday, then it ends')
  const over = P.spend({ ...u, ai: 595, extra: 10 }, 20)
  assert.deepEqual([over.ai, over.extra, P.minutesLeft(over), P.mustStop(over)], [605, 0, 0, false], 'month first, then bought hours, then the grace')
  assert.ok(P.mustStop({ ...u, ai: 660 }))
  assert.deepEqual([P.can('guest', 'ai'), P.can('free', 'stage'), P.can('premium', 'ai'), P.can('premium', 'deck'), P.can('trial', 'deck'), P.can('pro', 'report')], [false, false, true, false, true, true])
  assert.deepEqual([P.size(0), P.size(5e8), P.size(1e9), P.time(252), P.naira(15000)], ['0 MB', '500 MB', '1 GB', '4 h 12 min', '₦15,000']) }

// Every moving background has its picture (a missing one would show only a plain gradient).
{
  const { readFileSync } = await import('node:fs'), src = f => readFileSync(new URL(`./src/${f}`, import.meta.url), 'utf8')
  const ids = [...src('motion.tsx').matchAll(/id: '(\w+)'.*c: \['#/g)].map(m => m[1]), pics = src('shaders.ts')
  if (ids.length !== 36 || ids.some(id => !pics.includes(`\n  ${id}: \`vec3`) && !new RegExp(`\\n  ${id}: \`float|\\n  ${id}: \`vec3`).test(pics))) throw Error('a background has no picture')
}
{ // a site that says yes after the first whole picture still starts on it, not on the next one (seconds of black)
  const got = []
  const site = net.createServer(c => {
    let hand = Buffer.alloc(0), read
    const answer = (...v) => c.write(chunks(3, 20, 0, 0, pack(...v)))
    c.on('error', () => {})
    c.on('data', d => {
      if (read) return read(d)
      hand = Buffer.concat([hand, d])
      if (hand.length === 1537) c.write(Buffer.alloc(3073, 3))
      if (hand.length < 3073) return
      read = reader((type, body) => {
        if (type === 9) return got.push(body[0])
        if (type !== 20) return
        const [name, n] = unpack(body)
        if (name === 'connect') answer('_result', 1, null, {})
        if (name === 'createStream') answer('_result', n, null, 1)
        if (name === 'publish') setTimeout(() => answer('onStatus', 0, null, { level: 'status', code: 'NetStream.Publish.Start' }), 200)
      })
      read(hand.subarray(3073))
    })
  })
  await new Promise(r => site.listen(0, '127.0.0.1', r))
  process.env.SC_RTMP = `rtmp://127.0.0.1:${site.address().port}/live2`
  const s = streamer(), id = 'selftest-1', part = (kind, ts) => { const b = Buffer.alloc(13, 1); b[0] = kind; b.writeUInt32BE(ts, 1); b.writeUInt32BE(4, 5); return b }
  assert.ok(s.start({ id, sites: { youtube: 'made-up-key' }, format: { width: 640, height: 360, fps: 30, bitrate: 1e6 } }))
  s.feed(id, Buffer.concat([part(3, 0), part(0, 0), part(1, 0), part(4, 10), part(2, 33)]), 0)
  for (let i = 0; i < 60 && got.length < 3; i++) await new Promise(r => setTimeout(r, 50))
  assert.deepEqual(got, [0x17, 0x17, 0x27]) // the setup, the whole picture, the change after it
  s.stop(); site.close(); delete process.env.SC_RTMP
  console.log('stream start ok')
}
