# Smart Church

Worship presentation (EasyWorship-style) with OBS control built in. Works offline.
Full feature audit: `../FEATURE-MAP.md`.

## Run

```
npm install
npm start          # build + run on http://localhost:5174 (also serves phone remote + OBS lyrics on the LAN)
npm run dev        # development, http://localhost:5173
npm test           # parser self-checks
```

`npm start` prints the phone-remote address, the OBS Browser Source address and the remote PIN.

## Use

1. **Library**: Songs, Bible, Media (images, video, audio, PDF), Backgrounds, More (cameras, web, countdowns, text slides, sections). Tap to add to the service.
2. **Service**: drag to reorder. The Services menu saves, duplicates, prints, exports.
3. **Slides**: tap to go live. **Style** edits the theme; **Edit lyrics** handles order, reflow and CCLI info.
4. **Live**: ←/→ step through everything; B / C / L = black / clear / logo; P = play/pause video. The Outputs menu opens Projector, Stage and Lower third.
5. **Stream**: in OBS, open Tools › WebSocket Server Settings, enable it, then click Connect here.

## Offline

No CDNs. Fonts and Bible ship in the bundle; songs, services, themes, settings and usage live in localStorage; media in IndexedDB.
Windows sync over BroadcastChannel; OBS, phones and Stream Deck connect over the local network (`api.mjs`).
Needs internet only for: online background browsing, web/YouTube items, and the stream itself.

## Security

The local relay accepts screen changes only from this computer. Phones and Stream Deck need the PIN (random each start, or set `SC_PIN`).
