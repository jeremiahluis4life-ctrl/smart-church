// The sound the AI hears, levelled on the browser's audio thread (a busy page never drops pieces of speech), in 128 ms pieces.
// A quiet, far or dropping voice is lifted to a steady level: the transcribers skip quiet stretches whole, with the scriptures in them.
// - After a loud moment the gain is back up within about two seconds of quieter speech; in a pause it waits, so a cough doesn't deafen it.
// - Up to 100x, but never so much that the hall's own noise is as loud as a voice. A sudden shout is rounded off, never clipped.
// - A desk cable often carries the preacher on one side only, or the two sides cancel out when mixed: the louder side is used, never the mix.
// Messages: [sound, loudest, sudden cuts, side in use, share of it that was a voice]. The levelled sound also comes out, for the quick ear.
export const LEVEL = `registerProcessor('tap', class extends AudioWorkletProcessor {
  b = new Float32Array(2048); n = 0; lv = 0.02; g = 1; floor = 0; say = 0; side = 0; pk = 0; low = false; q = [0, 0]; top = 0; cut = 0; r1 = 0; r2 = 0
  process([i], [o]) {
    if (!i[0]) return true
    const v = i.map(c => { let e = 0; for (let k = 0; k < c.length; k++) e += c[k] * c[k]; return Math.sqrt(e / c.length) })
    for (let k = 0; k < 2; k++) this.q[k] = this.q[k] * 0.98 + (v[k] ?? 0) * 0.02
    if (this.q[1 - this.side] > this.q[this.side] * 2) this.side = 1 - this.side
    const s = i[this.side] ? this.side : 0, c = i[s], r = v[s]
    // speech fades out; a broken contact drops to nothing within a hundredth of a second
    if (r < 0.0003 && this.r1 >= 0.0003 && Math.max(this.r1, this.r2) > 0.02) this.cut++
    this.r2 = this.r1; this.r1 = r; this.top = Math.max(this.top, r)
    this.floor = Math.max(0.00005, r < this.floor || !this.floor ? this.floor * 0.8 + r * 0.2 : this.floor * 1.0008) // the hall when nobody speaks
    const voice = r > this.floor * 2.5
    if (voice) this.say += c.length
    this.pk = Math.max(r, this.pk * 0.97) // the last quarter second: well below the level means the voice itself dropped, not just a gap between words
    if (voice) this.low = this.pk < this.lv * (this.low ? 0.8 : 0.3) // once it has dropped, all the way back up
    this.lv = r > this.lv ? this.lv + (r - this.lv) * 0.3 : Math.max(r, this.lv * (voice && this.low ? 0.98 : 0.9985))
    const g = Math.max(1, Math.min(100, 0.25 / this.lv, 0.06 / this.floor)), was = this.g, out = o && o[0]
    this.g = g
    for (let k = 0; k < c.length; k++) {
      let y = c[k] * (was + (g - was) * (k / c.length)); const a = Math.abs(y)
      if (a > 0.7) y = Math.sign(y) * (0.7 + 0.3 * Math.tanh((a - 0.7) / 0.3))
      if (out) out[k] = y
      this.b[this.n++] = y
      if (this.n === 2048) { this.port.postMessage([this.b, this.top, this.cut, s, this.say / 2048]); this.top = this.cut = this.say = 0; this.b = new Float32Array(2048); this.n = 0 }
    }
    return true
  }
})`
