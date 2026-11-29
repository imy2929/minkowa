// Web Audio mixer, the distorted "chorus" of voices, and the opt-in microphone recorder.

const AC = window.AudioContext || window.webkitAudioContext
export const ctx = new AC()
const limiter = ctx.createDynamicsCompressor()
limiter.threshold.value = -14
limiter.knee.value = 4
limiter.ratio.value = 14
limiter.attack.value = 0.003
limiter.release.value = 0.2
limiter.connect(ctx.destination)
export const master = ctx.createGain()
master.gain.value = 0.9
master.connect(limiter)
const musicBus = ctx.createGain()
musicBus.gain.value = 0.42
musicBus.connect(master)
const sfxBus = ctx.createGain()
sfxBus.gain.value = 0.9
sfxBus.connect(master)
// Voices come through a narrow intercom.
const voiceBus = ctx.createGain()
voiceBus.gain.value = 1.1
const hp = ctx.createBiquadFilter()
hp.type = 'highpass'
hp.frequency.value = 280
const lp = ctx.createBiquadFilter()
lp.type = 'lowpass'
lp.frequency.value = 3600
voiceBus.connect(hp).connect(lp).connect(master)

export const buffers = {}
let muted = false

export function setMuted(m) {
  muted = m
  master.gain.setTargetAtTime(m ? 0 : 0.9, ctx.currentTime, 0.03)
}
export const isMuted = () => muted
export function resume() {
  if (ctx.state !== 'running') ctx.resume()
}

export async function load(name, url) {
  const data = await (await fetch(url)).arrayBuffer()
  buffers[name] = await ctx.decodeAudioData(data)
}

export function sfx(name, volume = 1, rate = 1) {
  const buffer = buffers[name]
  if (!buffer) return 0
  const src = ctx.createBufferSource()
  src.buffer = buffer
  src.playbackRate.value = rate
  const gain = ctx.createGain()
  gain.gain.value = volume
  src.connect(gain).connect(sfxBus)
  src.start()
  return buffer.duration / rate
}

/** A looping bed (music, room tone, heartbeat). Returns { set(volume, seconds), rate(value, seconds), stop() }. */
export function loop(name, volume, music = false) {
  const src = ctx.createBufferSource()
  src.buffer = buffers[name]
  src.loop = true
  const gain = ctx.createGain()
  gain.gain.value = 0
  gain.gain.setTargetAtTime(volume, ctx.currentTime, 0.8)
  src.connect(gain).connect(music ? musicBus : sfxBus)
  src.start()
  return {
    set: (v, s = 0.5) => gain.gain.setTargetAtTime(v, ctx.currentTime, s),
    rate: (v, s = 1) => src.playbackRate.setTargetAtTime(v, ctx.currentTime, s),
    stop: () => {
      gain.gain.setTargetAtTime(0, ctx.currentTime, 0.1)
      src.stop(ctx.currentTime + 0.6)
    },
  }
}

/** A spoken line. Returns its length in seconds (0 when the file is missing). */
export function voice(name, volume = 1) {
  const buffer = buffers[name]
  if (!buffer) return 0
  const src = ctx.createBufferSource()
  src.buffer = buffer
  const gain = ctx.createGain()
  gain.gain.value = volume
  src.connect(gain).connect(voiceBus)
  src.start()
  return buffer.duration
}

function clipCurve() {
  const n = 2048
  const curve = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1
    curve[i] = Math.max(-0.6, Math.min(0.6, x * 3)) / 0.6
  }
  return curve
}

/**
 * Voices repeating over each other, faster and more broken as it goes: `voices` = [{ buffers, pan }],
 * `seconds` = how long it builds. onPulse(index, strength) is called whenever a voice speaks.
 */
export function startChorus(voices, seconds, onPulse) {
  const t0 = ctx.currentTime
  const bus = ctx.createGain()
  bus.gain.value = 0.55
  const shaper = ctx.createWaveShaper()
  shaper.curve = clipCurve()
  shaper.oversample = '2x'
  const pre = ctx.createGain()
  pre.gain.value = 0.35
  const post = ctx.createGain()
  post.gain.value = 0.8
  const band = ctx.createBiquadFilter()
  band.type = 'bandpass'
  band.frequency.value = 1500
  band.Q.value = 0.35
  bus.connect(pre).connect(shaper).connect(band).connect(post).connect(master)
  const live = new Set()
  const state = voices.map((v, i) => {
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain()
    if (pan.pan) pan.pan.value = v.pan
    pan.connect(bus)
    return { ...v, pan, next: t0 + i * 0.9 }
  })
  let stopped = false
  const timer = setInterval(() => {
    if (stopped) return
    const now = ctx.currentTime
    const p = Math.min(1, (now - t0) / seconds)
    // Drive rises until every word is clipped flat; the level stays roughly where it was.
    pre.gain.setTargetAtTime(0.35 + p * p * 26, now, 0.2)
    post.gain.setTargetAtTime(0.8 / (1 + p * 1.6), now, 0.2)
    band.frequency.setTargetAtTime(1500 - p * 700, now, 0.3)
    state.forEach((v, i) => {
      if (now < v.next || live.size > 13 || !v.buffers.length) return
      const buffer = v.buffers[(Math.random() * v.buffers.length) | 0]
      const src = ctx.createBufferSource()
      src.buffer = buffer
      let rate = 1 + (Math.random() - 0.5) * p * 0.9
      if (p > 0.72) rate = rate + (0.52 - rate) * ((p - 0.72) / 0.28)
      src.playbackRate.value = Math.max(0.35, rate)
      if (p > 0.72) src.playbackRate.setTargetAtTime(0.42, now, 3)
      const gain = ctx.createGain()
      gain.gain.value = 0.9
      src.connect(gain).connect(v.pan)
      let len = buffer.duration
      if (p > 0.45 && Math.random() < p) {
        // stuck on a fragment
        const off = Math.random() * Math.max(0, buffer.duration - 0.5)
        len = 0.18 + Math.random() * 0.5
        src.start(now, off, len)
      } else src.start(now)
      live.add(src)
      src.onended = () => live.delete(src)
      const gap = (len / src.playbackRate.value) * (1 - p) + 0.5 * (1 - p) + 0.14
      v.next = now + gap * (0.7 + Math.random() * 0.6)
      if (onPulse) onPulse(i, 0.5 + p * 0.5)
    })
  }, 90)
  return {
    progress: () => Math.min(1, (ctx.currentTime - t0) / seconds),
    stop() {
      if (stopped) return
      stopped = true
      clearInterval(timer)
      bus.gain.cancelScheduledValues(ctx.currentTime)
      bus.gain.setValueAtTime(0, ctx.currentTime)
      for (const src of live) {
        try { src.stop() } catch (_) { /* already ended */ }
      }
      setTimeout(() => bus.disconnect(), 200)
    },
  }
}

// ── Microphone (only after the player agreed on the consent screen) ─────────────────────────────
/** False where the page is not allowed to use a microphone at all (then nobody is asked). */
export function micPossible() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) return false
  const policy = document.permissionsPolicy || document.featurePolicy
  try {
    if (policy && policy.allowsFeature) return policy.allowsFeature('microphone')
  } catch (_) { /* unknown: let the browser decide when asked */ }
  return true
}

export const mic = {
  stream: null,
  analyser: null,
  data: null,
  enabled: false,
  async enable() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) return false
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
    } catch (_) {
      return false
    }
    const src = ctx.createMediaStreamSource(this.stream)
    this.analyser = ctx.createAnalyser()
    this.analyser.fftSize = 512
    this.data = new Float32Array(512)
    src.connect(this.analyser) // measured only; never played back from here
    this.enabled = true
    return true
  },
  level() {
    if (!this.enabled) return 0
    this.analyser.getFloatTimeDomainData(this.data)
    let sum = 0
    for (let i = 0; i < this.data.length; i++) sum += this.data[i] * this.data[i]
    return Math.min(1, Math.sqrt(sum / this.data.length) * 7)
  },
  /** Record `ms` of the microphone. Resolves to a Blob when somebody actually spoke, otherwise null. */
  capture(ms) {
    if (!this.enabled) return Promise.resolve(null)
    return new Promise((resolve) => {
      let rec
      try {
        rec = new MediaRecorder(this.stream, { audioBitsPerSecond: 16000 })
      } catch (_) {
        resolve(null)
        return
      }
      const parts = []
      let voiced = 0
      const probe = setInterval(() => { if (this.level() > 0.16) voiced++ }, 100)
      rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data) }
      rec.onstop = () => {
        clearInterval(probe)
        resolve(voiced >= 5 && parts.length ? new Blob(parts, { type: rec.mimeType }) : null)
      }
      rec.onerror = () => { clearInterval(probe); resolve(null) }
      rec.start()
      setTimeout(() => { if (rec.state !== 'inactive') rec.stop() }, ms)
    })
  },
  dispose() {
    if (this.stream) for (const track of this.stream.getTracks()) track.stop()
    this.stream = null
    this.analyser = null
    this.enabled = false
  },
}

export async function blobToChunks(blob, size = 3600) {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000))
  const b64 = btoa(bin)
  const out = []
  for (let i = 0; i < b64.length; i += size) out.push(b64.slice(i, i + size))
  return out
}

export async function chunksToBuffer(chunks) {
  const bin = atob(chunks.join(''))
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return ctx.decodeAudioData(bytes.buffer)
}
