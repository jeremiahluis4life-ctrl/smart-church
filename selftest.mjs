// Parser self-check. Run: node selftest.mjs
import assert from 'node:assert'
import { readFileSync } from 'node:fs'
import { makeTitle, TITLE_BG, TITLE_MAX, titlePresets, describeTheme, youtubeEmbed, formatDuration, importSongText, linesToText, lyricsToSlides, maskDuration, parseDuration, seedSongs, songSlides } from './src/data.ts'
import { apiVerses, BOOKS, CHAPTERS, findBooks, parseRef, passage, searchIn } from './src/bible.ts'
import { importBible } from './src/bibleImport.ts'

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
assert.match(youtubeEmbed('https://www.youtube.com/live/abcDEF12345?si=x'), /embed\/abcDEF12345/)
assert.match(youtubeEmbed('https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv'), /live_stream\?channel=UCabcdefghijklmnopqrstuv/)
{ // Titles: trimmed, capped, one title slide, every look has a background
  const t = makeTitle('  Opening Prayer ', 'calm', 'lower')
  assert.deepEqual([t.kind, t.title, t.themeId, t.slides.length], ['title', 'Opening Prayer', 'plain', 1])
  assert.deepEqual(t.slides[0], { kind: 'title', text: 'Opening Prayer', preset: 'calm', layout: 'lower' })
  assert.equal(makeTitle('x'.repeat(90), 'plain', 'full').title.length, TITLE_MAX)
  assert.ok(titlePresets.every(p => TITLE_BG[p.id]), 'a background for every preset')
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
  for (const s of seedSongs) assert.ok(!hymns.some(h => h.title === s.title), `no duplicate of seed song ${s.title}`)
}
console.log('hymnal ok')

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
  reader.cancel(); srv.close()
  console.log('relay ok')
}
