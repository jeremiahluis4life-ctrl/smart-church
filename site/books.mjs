// The King James Bible as one small file per book, so the landing page's first verse doesn't wait for all of it. Run by `npm run site` and by pages.yml.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
const out = new URL('assets/kjv/', import.meta.url), { books, ...about } = JSON.parse(readFileSync(new URL('../public/bibles/KJV.json', import.meta.url), 'utf8'))
if (books.length !== 66) throw Error(`66 books expected, found ${books.length}`)
mkdirSync(out, { recursive: true })
for (const b of books) writeFileSync(new URL(`${b.id}.json`, out), JSON.stringify({ ...about, books: [b] }))
