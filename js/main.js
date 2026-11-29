// 第四監視室 — page side: screens, monitors, sound and the staged events around what server.js decides.
/* global Palcade */
import { TL, CAT, ANGLES, angleAt, phaseAt } from './catalog.js'
import { messages } from './i18n.js'
import * as au from './audio.js'
import { initView, drawMonitor, drawReview } from './view.js'

const $ = (id) => document.getElementById(id)
const palcade = await Palcade.init({ startScreen: true })
const text = await palcade.i18n.create({ messages })
const t = (key, params) => text.t(key, params)
const analytics = palcade.world && palcade.world.analytics
const funnel = (n, name) => { try { analytics && analytics.logOnboardingFunnelStep(n, name) } catch (_) { /* statistics only */ } }

// ── State ───────────────────────────────────────────────────────────────────────────────────────
let room = null
let st = null
let me = -1
let focusCam = 0
let retuneAt = -1e9
let allStaticAt = -1e9
let loaded = false
let preStarted = false
let startedRound = -1
let phaseKey = ''
let consent = null // null = not answered this round, true / false
let micUsed = false
let filling = false
let firstReport = false
let scoreSent = -1
let captures = 0
let capturing = false
let seq = 0 // cancels queued speech when the phase moves on
let blat = null
let chorus = null
let lastAngle = -1
let fired = {}
let finOrder = null
let beds = null
const fxMon = [null, null, null, null]
const lastLow = [0, 0, 0, 0]
const meters = [0, 0, 0, 0]
const meterTarget = [0, 0, 0, 0]
const speakUntil = [0, 0, 0, 0]
const clips = {}
const clipParts = {}
const img = { rooms: [[], [], [], []], sp: {} }
const ISO = { cam5: [34, 38, 42, 46], black: [58, 72], scare: 60.5, back: 72 }
const MIM = { cam5: [30, 34, 38, 42], black: [50, 66], scare: 52.5, back: 66 }
const BLATANT = { k: 'stand', x: 0.5, y: 1.12, h: 1.05 }

const mons = [...document.querySelectorAll('.mon')]
const canvases = mons.map((m) => m.querySelector('canvas'))
const g2d = canvases.map((c) => c.getContext('2d'))
const seatEls = [...document.querySelectorAll('.seat')]
const serverNow = () => (room && room.serverNow ? room.serverNow() : Date.now())
const myId = () => (room && room.me ? room.me.id : palcade.player && palcade.player.id)
const camTag = (c) => 'CAM-0' + (c + 1)
const seatName = (i) => (st && st.seats[i] ? st.seats[i].n : '')

const canRecord = au.micPossible()

// ── Static text ─────────────────────────────────────────────────────────────────────────────────
const cache = {}
function setText(el, value) {
  const node = typeof el === 'string' ? $(el) : el
  if (node.textContent !== value) node.textContent = value
}
function renderStatic() {
  document.documentElement.lang = text.locale
  document.title = t('title')
  $('langSel').value = text.locale
  setText('tOrg', t('org')); setText('tTitle', t('title')); setText('tTag', t('tagline')); setText('tHow', t('howLine')); setText('tWarn', t('warn'))
  setText('hudOrg', t('org')); setText('corLabel', t('hudCor')); setText('sealedLabel', t('hudSealed')); setText('missedLabel', t('hudMissed'))
  setText('menuBtn', t('menu')); setText('muteBtn', au.isMuted() ? t('unmute') : t('mute'))
  setText('lTitle', t('lobbyTitle')); setText('cTitle', t('consentTitle')); setText('cBody', canRecord ? t('consentBody') : t('consentNA'))
  setText('cAllow', t('consentAllow')); setText('cDeny', canRecord ? t('consentDeny') : t('readyBtn'));
  $('cAllow').classList.toggle('hidden', !canRecord); $('cTitle').classList.toggle('hidden', !canRecord); $('cDeny').className = canRecord ? 'ghost' : 'primary'; setText('startBtn', t('startNow')); setText('lNote', t('fillNote'))
  setText('mTitle', t('menuTitle')); setText('mHow1', t('menuHow1')); setText('mHow2', t('menuHow2')); setText('mHow3', t('menuHow3'))
  setText('mNote', t('menuNote')); setText('menuClose', t('close'))
  setText('rsOrg', t('org')); setText('rsTitle', t('resTitle')); setText('rsGradeLabel', t('resGrade')); setText('againBtn', t('again')); setText('exitBtn', t('exit'))
  setText('enterBtn', loaded ? t('enter') : t('loading', { p: loadPct }))
  for (const key of Object.keys(cache)) delete cache[key]
  if (reviewShown) showReview(reviewShown)
  resultLines = -1
  $('rsLines').textContent = ''
}
text.onChange(renderStatic)
$('langSel').onchange = () => text.setLocale($('langSel').value)

// ── Loading ─────────────────────────────────────────────────────────────────────────────────────
let loadPct = 0
function loadImage(url) {
  return new Promise((resolve, reject) => {
    const im = new Image()
    im.onload = () => resolve(im)
    im.onerror = () => reject(new Error('image ' + url))
    im.src = url
  })
}
const SOUNDS = ['bgm', 'hum', 'press', 'seal', 'buzz', 'static', 'sting', 'scream', 'drop', 'back', 'heart', 'whisper', 'chime', 'click',
  'st_b1', 'st_b2', 'st_b3', 'st_r1', 'st_r2', 'st_back', 'st_endiso', 'st_endmim']
for (let v = 0; v < 3; v++) for (const l of ['greet', 'seal', 'praise', 'miss', 'blame', 'idle', 'weird', 'mad1', 'mad2']) SOUNDS.push(`v${v}_${l}`)

async function preload() {
  const jobs = []
  for (let c = 0; c < 4; c++) for (let a = 0; a < 3; a++) jobs.push(loadImage(`assets/c${c + 1}${ANGLES[a]}.jpg`).then((im) => { img.rooms[c][a] = im }))
  for (const n of ['stand', 'shadow', 'face', 'crawl', 'hand', 'hang']) jobs.push(loadImage(`assets/sp_${n}.png`).then((im) => { img.sp[n] = im }))
  jobs.push(loadImage('assets/scare.jpg').then((im) => { img.scare = im }))
  jobs.push(loadImage('assets/cam5.jpg').then((im) => { img.cam5 = im }))
  jobs.push(document.fonts.load('16px "DotGothic16"'), document.fonts.load('800 32px "Shippori Mincho B1"'))
  for (const s of SOUNDS) jobs.push(au.load(s, `audio/${s}.mp3`))
  let done = 0
  await Promise.all(jobs.map((job) => job.catch((e) => console.error(e)).then(() => {
    done++
    loadPct = Math.round((done / jobs.length) * 100)
    if (!loaded) setText('enterBtn', t('loading', { p: loadPct }))
  })))
  loaded = true
  $('enterBtn').disabled = false
  setText('enterBtn', t('enter'))
  funnel(1, 'Loaded')
}

// ── Small UI helpers ────────────────────────────────────────────────────────────────────────────
let bannerTimer = 0
function banner(msg, seconds = 3, red = false) {
  const el = $('banner')
  clearTimeout(bannerTimer)
  el.textContent = msg
  el.className = red ? 'red' : ''
  void el.offsetWidth
  if (seconds) bannerTimer = setTimeout(() => el.classList.add('hidden'), seconds * 1000)
}
let subTimer = 0
function showSub(who, line, seconds, staff = false) {
  clearTimeout(subTimer)
  $('subs').className = staff ? 'staff' : ''
  setText('subWho', who)
  setText('subText', line)
  subTimer = setTimeout(() => $('subs').classList.add('hidden'), seconds * 1000)
}
function feed(line, bad = false) {
  const el = document.createElement('div')
  el.textContent = line
  if (bad) el.className = 'bad'
  $('feed').appendChild(el)
  while ($('feed').children.length > 4) $('feed').firstChild.remove()
  setTimeout(() => el.remove(), 5500)
}
function shake() {
  const s = $('stage')
  s.classList.remove('shake')
  void s.offsetWidth
  s.classList.add('shake')
}
function note(msg) {
  $('note').classList.toggle('hidden', !msg)
  setText('note', msg || '')
}

// ── Speech ──────────────────────────────────────────────────────────────────────────────────────
function staffSay(keys) {
  const mine = ++seq
  let delay = 0
  for (const key of keys) {
    const len = (au.buffers[key] ? au.buffers[key].duration : 4) + 0.5
    setTimeout(() => {
      if (seq !== mine) return
      au.voice(key, 1)
      showSub(t('staffName'), t(key), len, true)
    }, delay * 1000)
    delay += len
  }
}
function aiSay(seat, line) {
  const s = st && st.seats[seat]
  if (!s || s.v < 0) return
  const key = `v${s.v}_${line}`
  const len = au.voice(key, 0.95)
  if (!len) return
  speakUntil[seat] = performance.now() + len * 1000
  showSub(s.n, t(key), len + 0.5)
}

// ── Reactions recorded with consent ─────────────────────────────────────────────────────────────
async function captureReaction(ms) {
  if (!au.mic.enabled || capturing || captures >= 4 || !room) return
  capturing = true
  captures++
  try {
    const blob = await au.mic.capture(ms)
    if (blob && room && st && st.ph === 'play') {
      const chunks = await au.blobToChunks(blob)
      const k = Math.random().toString(36).slice(2, 10)
      if (chunks.length <= 12) chunks.forEach((d, i) => room.send({ type: 'clip', k, i, n: chunks.length, d, m: blob.type }))
    } else captures--
  } finally {
    capturing = false
  }
}
async function receiveClip(d) {
  if (d.s === me) return
  const key = d.s + ':' + d.k
  const parts = clipParts[key] || (clipParts[key] = [])
  parts[d.i] = d.d
  for (let i = 0; i < d.n; i++) if (parts[i] === undefined) return
  delete clipParts[key]
  try {
    const buffer = await au.chunksToBuffer(parts)
    const list = clips[d.s] || (clips[d.s] = [])
    if (list.length < 4 && buffer.duration > 0.4) list.push(buffer)
  } catch (_) { /* this browser cannot decode the other one's recording: the stock voices are used */ }
}
function discardRecordings() {
  au.mic.dispose()
  for (const key of Object.keys(clips)) delete clips[key]
  for (const key of Object.keys(clipParts)) delete clipParts[key]
}

// ── Events from the room ────────────────────────────────────────────────────────────────────────
function triggerMiss(cam, ang, v, blame, special) {
  const pl = special ? special.pl : v >= 0 ? CAT[cam][ang][v] : null
  const who = blame < 0 ? t('blameNone') : blame === me ? t('blameYou') : t('blameLine', { name: seatName(blame) })
  fxMon[cam] = {
    kind: 'miss', at: performance.now(), img: img.rooms[cam][ang], pl,
    texts: { missed: t('missed'), replay: t('replay', { cam: camTag(cam) }), omen: special ? special.omen : t('omen', { s: TL.SHOW2 }), blame: who },
  }
  mons[cam].classList.add('alert')
  setTimeout(() => mons[cam].classList.remove('alert'), 2300)
  au.sfx('sting', 1)
  shake()
  feed(t('feedMiss', { cam: camTag(cam) }) + ' — ' + who, true)
}

function onMessage(d) {
  if (!d || !st) return
  const now = performance.now()
  if (d.e === 'seal') {
    fxMon[d.c] = { kind: 'seal', at: now, text: t('sealedStamp') }
    au.sfx('seal', d.by === me ? 1 : 0.6)
    feed(t('feedSeal', { cam: camTag(d.c), name: aiGone() && st.seats[d.by] && st.seats[d.by].k === 'a' ? '———' : seatName(d.by) }))
  } else if (d.e === 'false') {
    fxMon[d.c] = { kind: 'false', at: now }
    au.sfx('buzz', d.by === me ? 1 : 0.5)
    feed(t('feedFalse', { cam: camTag(d.c), name: seatName(d.by) }), true)
  } else if (d.e === 'miss') {
    triggerMiss(d.c, d.a, d.v, d.bl, null)
    if (d.bl !== me) captureReaction(d.fk ? 7000 : 5000)
  } else if (d.e === 'say') {
    aiSay(d.s, d.l)
  } else if (d.e === 'lvl') {
    if (d.s !== me) meterTarget[d.s] = d.v / 9
  } else if (d.e === 'clip') {
    receiveClip(d)
  }
}

// ── The finale ──────────────────────────────────────────────────────────────────────────────────
function finale(now) {
  const F = { on: false, mode: null, tf: -1, black: false, cam5: [false, false, false, false], comms: false, glitch: false, gone: false, chorusOn: false }
  if (!st || st.ph !== 'play' || !st.fin) return F
  F.mode = st.fin.m
  F.tf = (now - st.fin.s) / 1000
  const P = F.mode === 'iso' ? ISO : MIM
  F.gone = F.mode === 'mim' && F.tf >= P.black[0]
  if (F.tf < 0 || F.tf >= TL.FIN_LEN) return F
  F.on = true
  F.black = F.tf >= P.black[0] && F.tf < P.black[1]
  if (!finOrder) finOrder = [0, 1, 2, 3].filter((c) => c !== focusCam).concat(focusCam)
  finOrder.forEach((cam, i) => { F.cam5[cam] = F.tf >= P.cam5[i] && F.tf < P.black[1] })
  F.comms = F.mode === 'iso' && F.tf < P.back
  F.chorusOn = F.mode === 'iso' ? F.tf >= 20 && F.tf < P.black[0] : F.tf < P.black[0]
  F.glitch = F.mode === 'mim' && F.tf >= 8 && F.tf < P.black[0]
  return F
}
function aiGone() {
  return !!(st && st.ph === 'play' && st.fin && st.fin.m === 'mim' && serverNow() >= st.fin.s + MIM.black[0] * 1000)
}

let lastChorusText = 0
function chorusText(name, line, p) {
  const now = performance.now()
  if (now - lastChorusText < 260 - p * 180) return
  lastChorusText = now
  const el = document.createElement('span')
  const small = document.createElement('small')
  small.textContent = name
  el.append(small, line)
  el.style.left = 4 + Math.random() * 62 + '%'
  el.style.top = 8 + Math.random() * 64 + '%'
  el.style.fontSize = 2.4 + p * 5.4 + Math.random() * 1.2 + 'vmin'
  el.style.transform = `rotate(${(Math.random() - 0.5) * p * 14}deg)`
  $('chorus').appendChild(el)
  setTimeout(() => el.remove(), 2400)
}
function stopChorus() {
  if (chorus) chorus.stop()
  chorus = null
  $('chorus').textContent = ''
}
function startChorus(mode, seconds) {
  stopChorus()
  const seats = []
  st.seats.forEach((s, i) => { if (s && (mode === 'iso' ? i !== me : s.k === 'a')) seats.push(i) })
  const pans = [-0.8, 0.8, 0]
  const voices = seats.map((i, n) => {
    const v = mode === 'iso' ? n % 3 : st.seats[i].v
    const stock = mode === 'iso' ? ['blame', 'mad1', 'mad2'] : ['mad1', 'mad2', 'blame', 'greet']
    const list = stock.map((l) => au.buffers[`v${v}_${l}`]).filter(Boolean)
    // What the others really said earlier tonight comes first; the stock voices creep in underneath.
    const real = mode === 'iso' && clips[i] ? clips[i] : []
    return { buffers: real.length ? real.concat(real, list.slice(2)) : list, pan: pans[n % 3], seat: i, v }
  })
  if (!voices.length) return
  chorus = au.startChorus(voices, seconds, (n, strength) => {
    const voice = voices[n]
    meterTarget[voice.seat] = strength
    speakUntil[voice.seat] = performance.now() + 500
    const p = chorus ? chorus.progress() : 1
    const line = p > 0.78 ? t('atkFinal') : mode === 'iso' ? t('atk' + (1 + ((Math.random() * 5) | 0))) : t(`v${voice.v}_mad${Math.random() < 0.5 ? 1 : 2}`)
    chorusText(seatName(voice.seat), line, p)
  })
}
function scare() {
  $('scare').classList.remove('hidden')
  au.sfx('scream', 1)
  shake()
  setTimeout(() => $('scare').classList.add('hidden'), 1300)
}

function runCues(F) {
  if (!F.on) return
  const tf = F.tf
  const cue = (at, id, fn) => {
    if (tf < at || fired[id]) return
    fired[id] = true
    if (tf - at < 3) fn()
  }
  if (F.mode === 'iso') {
    cue(0, 'cut', () => {
      seq++
      au.sfx('drop', 1)
      allStaticAt = performance.now()
      banner(t('commsLost'), 0, true)
      beds.bgm.set(0.12, 1)
      beds.heart.set(0.9, 2)
    })
    cue(4, 'sub', () => showSub(t('sysName'), t('commsLostSub'), 6))
    cue(12, 'blat', () => { blat = { cam: focusCam, at: performance.now() } })
    cue(15, 'miss', () => {
      const cam = blat ? blat.cam : focusCam
      blat = null
      triggerMiss(cam, angleAt(cam, (serverNow() - st.t0) / 1000), -1, me, { omen: t('isoOmen'), pl: BLATANT })
    })
    cue(20, 'chorus', () => startChorus('iso', ISO.black[0] - 20))
    cue(ISO.black[0], 'black', () => { stopChorus(); beds.bgm.set(0, 0.05); $('banner').classList.add('hidden') })
    cue(ISO.scare, 'scare', scare)
    cue(ISO.back, 'back', () => {
      beds.heart.set(0, 1.5)
      beds.bgm.set(1, 3)
      au.sfx('back', 1)
      allStaticAt = performance.now()
      banner(t('commsBack', { s: ISO.back }), 7)
      staffSay(['st_back'])
    })
    cue(ISO.back + 5.5, 'sub2', () => showSub(t('sysName'), t('commsBackSub'), 6))
  } else {
    cue(0, 'mad', () => { seq++; startChorus('mim', MIM.black[0]); beds.bgm.set(0.2, 2) })
    cue(6, 'hum', () => { beds.hum.rate(0.6, 10); beds.heart.set(0.8, 6) })
    cue(MIM.black[0], 'black', () => { stopChorus(); beds.bgm.set(0, 0.05); beds.hum.set(0, 0.05) })
    cue(MIM.scare, 'scare', scare)
    cue(MIM.back, 'back', () => {
      beds.heart.set(0, 1.5)
      beds.hum.rate(1, 0.5)
      beds.hum.set(0.5, 2)
      beds.bgm.set(1, 4)
      au.sfx('back', 1)
      allStaticAt = performance.now()
      banner(t('mimCount', { n: st.seats.filter((s) => s && s.k === 'h').length }), 9, true)
    })
  }
}

// ── Phases of the night ─────────────────────────────────────────────────────────────────────────
let reviewShown = 0
let resultLines = -1
function showReview(n) {
  reviewShown = n
  const list = st.log.filter((e) => e.n === n)
  setText('rvTitle', t('reviewTitle', { n }))
  setText('rvCount', list.length ? t('reviewCount', { a: st.sealed, b: st.missed }) : t('reviewNone') + ' ' + t('reviewCount', { a: st.sealed, b: st.missed }))
  const box = $('rvList')
  box.textContent = ''
  list.slice(-4).forEach((e, i) => {
    const fig = document.createElement('figure')
    fig.style.animationDelay = i * 0.25 + 's'
    const c = document.createElement('canvas')
    c.width = 384
    c.height = 216
    drawReview(c.getContext('2d'), 384, 216, img.rooms[e.c][e.a], e.v >= 0 ? CAT[e.c][e.a][e.v] : null, img.sp)
    const cap = document.createElement('figcaption')
    const who = e.bl < 0 ? t('blameNone') : e.bl === me ? t('blameYou') : t('blameLine', { name: seatName(e.bl) })
    cap.textContent = t('reviewItem', { cam: camTag(e.c) + ' ' + t('cam' + e.c), s: TL.SHOW2, who })
    fig.append(c, cap)
    box.appendChild(fig)
  })
  $('review').classList.remove('hidden')
}
function hideReview() {
  reviewShown = 0
  $('review').classList.add('hidden')
}

function grade() {
  const fakes = st.fakes || st.log.filter((e) => e.fk).length
  const real = Math.max(0, st.missed - fakes)
  const ratio = st.sealed + real ? st.sealed / (st.sealed + real) : 0
  const g = ratio >= 0.95 && st.cor < 15 ? 'S' : ratio >= 0.85 ? 'A' : ratio >= 0.7 ? 'B' : ratio >= 0.5 ? 'C' : 'D'
  return { g, fakes, real, score: Math.max(0, st.sealed * 100 - real * 40 - st.falses * 10) }
}
function updateResult(tSec) {
  const r = grade()
  setText('rsGrade', r.g)
  const stats = [[t('resSealed'), st.sealed], [t('resMissed'), st.missed], [t('resFalse'), st.falses], [t('resCor'), st.cor]]
  const key = text.locale + JSON.stringify(stats)
  if (cache.stats !== key) {
    cache.stats = key
    $('rsStats').textContent = ''
    for (const [label, value] of stats) {
      const div = document.createElement('div')
      const dt = document.createElement('dt')
      const dd = document.createElement('dd')
      dt.textContent = label
      dd.textContent = value
      div.append(dt, dd)
      $('rsStats').appendChild(div)
    }
  }
  const since = st.ph === 'done' ? 99 : tSec - TL.END
  const humans = st.seats.filter((s) => s && s.k === 'h').length
  const names = st.seats.filter((s) => s && s.k === 'a').map((s) => s.n).join(' / ')
  const lines = [
    [5, t('resFake', { n: r.fakes }), ''],
    [11, st.fin && st.fin.m === 'mim' ? t('resMim', { n: humans, names }) : t('resIso'), ''],
    [17, micUsed ? t('resMicOn') : t('resMicOff'), 'calm'],
  ]
  if (!r.fakes) lines.shift()
  const show = lines.filter((l) => since >= l[0]).length
  if (show !== resultLines) {
    resultLines = show
    $('rsLines').textContent = ''
    lines.slice(0, show).forEach(([, line, cls]) => {
      const p = document.createElement('p')
      p.textContent = line
      if (cls) p.className = cls
      $('rsLines').appendChild(p)
    })
  }
  const done = st.ph === 'done'
  const host = st.host === myId()
  $('againBtn').classList.toggle('hidden', !done)
  $('exitBtn').classList.toggle('hidden', !done)
  $('againBtn').disabled = !host
  setText('againBtn', host ? t('again') : t('waitHost'))
  if (done && scoreSent !== st.round) {
    scoreSent = st.round
    palcade.gameservice.scores.submit(r.score).catch((e) => console.error(e))
    funnel(5, 'Finished night')
  }
}

function onPhase(ph, tSec) {
  const late = tSec - (ph.id === 'brief' ? 0 : ph.id === 'ses' ? [0, TL.S1, TL.S2, TL.S3][ph.n] : ph.id === 'brk' ? [0, TL.B1, TL.B2][ph.n] : TL.END) > 5
  if (ph.id === 'brief') {
    banner(t('phBrief'), 4)
    if (!late) staffSay(['st_b1', 'st_b2', 'st_b3'])
  } else if (ph.id === 'ses') {
    hideReview()
    if (!late) {
      au.sfx('chime', 0.9)
      banner(t('sesStart', { n: ph.n }), 3.5)
    }
  } else if (ph.id === 'brk') {
    showReview(ph.n)
    if (!late) {
      au.sfx('chime', 0.9)
      staffSay([ph.n === 1 ? 'st_r1' : 'st_r2'])
    }
  } else if (ph.id === 'end') {
    hideReview()
    stopChorus()
    micUsed = micUsed || au.mic.enabled
    discardRecordings()
    $('result').classList.remove('hidden')
    if (!late) {
      au.sfx('chime', 0.9)
      staffSay([st.fin && st.fin.m === 'mim' ? 'st_endmim' : 'st_endiso'])
    }
  }
}

function startBeds() {
  if (beds) return
  beds = { bgm: au.loop('bgm', 1, true), hum: au.loop('hum', 0.5), heart: au.loop('heart', 0), whisper: au.loop('whisper', 0) }
}

function onRoundStart() {
  fired = {}
  finOrder = null
  blat = null
  firstReport = false
  captures = 0
  resultLines = -1
  for (let i = 0; i < 4; i++) fxMon[i] = null
  stopChorus()
  $('lobby').classList.add('hidden')
  $('result').classList.add('hidden')
  $('hud').classList.remove('hidden')
  $('black').classList.add('hidden')
  if (beds) { beds.bgm.set(1, 1); beds.hum.set(0.5, 1); beds.hum.rate(1, 0.2); beds.heart.set(0, 0.2) }
  if (preStarted) preStarted = false
  else palcade.gameservice.start().catch((e) => console.error(e))
  funnel(3, 'Watch started')
  if (me >= 0) {
    focusCam = me
    room.send({ type: 'focus', cam: me })
  }
}

// ── Lobby ───────────────────────────────────────────────────────────────────────────────────────
function updateLobby(now) {
  const lobby = st.ph === 'lobby' || st.ph === 'fill'
  $('lobby').classList.toggle('hidden', !lobby)
  if (!lobby) return
  $('hud').classList.add('hidden')
  $('result').classList.add('hidden')
  const key = text.locale + JSON.stringify(st.seats) + st.host + me
  if (cache.seats !== key) {
    cache.seats = key
    $('lSeats').textContent = ''
    st.seats.forEach((s, i) => {
      const li = document.createElement('li')
      const name = document.createElement('span')
      const state = document.createElement('em')
      if (!s) {
        li.className = 'empty'
        name.textContent = t('seatEmpty')
      } else {
        name.textContent = s.n + (i === me ? ` (${t('seatYou')})` : '') + (s.id === st.host ? ` [${t('hostTag')}]` : '')
        state.textContent = s.r ? t('seatReady') : t('seatPending')
        if (s.r) state.className = 'ok'
        if (i === me) li.className = 'me'
      }
      li.append(name, state)
      $('lSeats').appendChild(li)
    })
  }
  const mine = me >= 0 ? st.seats[me] : null
  const answered = consent !== null && mine && mine.r
  $('consent').classList.toggle('hidden', !!answered || me < 0)
  let status
  if (st.ph === 'fill') status = t('filling')
  else if (st.cdEnd) status = t('lobbyStartsIn', { s: Math.max(0, Math.ceil((st.cdEnd - now) / 1000)) })
  else status = t('lobbyWaiting', { s: Math.max(0, Math.ceil((st.lobbyEnd - now) / 1000)) })
  if (answered && canRecord) status += ' ／ ' + (consent ? t('consentOn') : t('consentOff'))
  setText('lStatus', status)
  $('startBtn').classList.toggle('hidden', !(answered && st.host === myId() && st.ph === 'lobby'))
  // The host brings in machine watchers for the seats nobody took.
  if (st.ph === 'fill' && st.host === myId() && !filling) {
    filling = true
    ;(async () => {
      try {
        const bot = palcade.gameservice.bot
        if (!bot || !bot.create) throw new Error('no bots here')
        for (let n = st.seats.filter((s) => !s).length; n > 0; n--) await bot.create()
      } catch (_) {
        if (room) room.send({ type: 'fillfail' })
      }
    })()
  }
  if (st.ph !== 'fill') filling = false
}
async function answerConsent(allow) {
  au.resume()
  au.sfx('click', 1)
  let ok = false
  if (allow) {
    ok = await au.mic.enable()
    if (!ok) { note(t('consentFail')); setTimeout(() => note(''), 5000) }
  }
  consent = ok
  if (room) room.send({ type: 'ready', mic: ok })
}
$('cAllow').onclick = () => answerConsent(true)
$('cDeny').onclick = () => answerConsent(false)
$('startBtn').onclick = () => { au.sfx('click', 1); room.send({ type: 'start' }) }
$('againBtn').onclick = () => { au.sfx('click', 1); room.send({ type: 'again' }) }
$('exitBtn').onclick = () => palcade.gameservice.exit()

// ── Input ───────────────────────────────────────────────────────────────────────────────────────
function setFocus(cam) {
  if (cam === focusCam && st && st.ph === 'play') return
  focusCam = cam
  retuneAt = performance.now()
  if (st && st.ph === 'play') {
    au.sfx('static', 0.7, 0.9 + Math.random() * 0.2)
    if (me >= 0) room.send({ type: 'focus', cam })
  }
}
function pressButton() {
  const btn = $('redBtn')
  btn.classList.add('down')
  setTimeout(() => btn.classList.remove('down'), 130)
  au.resume()
  au.sfx('press', 1, 0.95 + Math.random() * 0.1)
  if (!st || st.ph !== 'play' || me < 0) return
  if (!firstReport) { firstReport = true; funnel(4, 'First report') }
  room.send({ type: 'report' })
}
mons.forEach((m, cam) => m.addEventListener('pointerdown', () => { if (room) setFocus(cam) }))
$('redBtn').addEventListener('pointerdown', (e) => { e.preventDefault(); pressButton() })
function toggleMute() {
  au.setMuted(!au.isMuted())
  setText('muteBtn', au.isMuted() ? t('unmute') : t('mute'))
}
$('muteBtn').onclick = toggleMute
function toggleMenu(open) {
  $('menu').classList.toggle('hidden', open === undefined ? !$('menu').classList.contains('hidden') : !open)
}
$('menuBtn').onclick = () => toggleMenu()
$('menuClose').onclick = () => toggleMenu(false)
addEventListener('keydown', (e) => {
  if (e.repeat || e.target.tagName === 'SELECT') return
  if (e.code === 'Escape') toggleMenu()
  else if (e.code === 'KeyM') toggleMute()
  else if (!room) return
  else if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); pressButton() }
  else if (/^(Digit|Numpad)[1-4]$/.test(e.code)) setFocus(Number(e.code.slice(-1)) - 1)
})

// ── Start ───────────────────────────────────────────────────────────────────────────────────────
$('enterBtn').onclick = async () => {
  if (!loaded || room) return
  $('enterBtn').disabled = true
  au.resume()
  au.sfx('click', 1)
  startBeds()
  try {
    if (!palcade.roomStart) {
      await palcade.gameservice.start()
      preStarted = true
    }
    room = window.__localRoom ? await window.__localRoom() : await palcade.room.join()
  } catch (e) {
    console.error(e)
    $('enterBtn').disabled = false
    return
  }
  st = room.state || null
  room.on('state', (s) => { st = s })
  room.on('message', onMessage)
  room.on('disconnected', () => note(t('reconnecting')))
  room.on('reconnected', () => { note(''); st = room.state || st })
  room.on('closed', () => { room = null; st = null; $('title').classList.remove('hidden'); $('enterBtn').disabled = false; $('lobby').classList.add('hidden'); $('hud').classList.add('hidden') })
  $('title').classList.add('hidden')
  funnel(2, 'Entered room')
}

// ── Per-frame ───────────────────────────────────────────────────────────────────────────────────
function resize() {
  const dpr = Math.min(1.5, window.devicePixelRatio || 1)
  for (const c of canvases) {
    const w = Math.max(160, Math.min(900, Math.round(c.clientWidth * dpr)))
    if (c.width !== w) { c.width = w; c.height = Math.round((w * 9) / 16) }
  }
}
addEventListener('resize', resize)

function clockText(sec) {
  const s = ((7200 + Math.floor(sec)) % 86400 + 86400) % 86400
  const p = (n) => String(n).padStart(2, '0')
  return `2026/11/28 ${p(Math.floor(s / 3600))}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`
}

let lastUi = 0
function updateUi(now, tSec, F) {
  if (!st) return
  me = st.seats.findIndex((s) => s && s.id === myId())
  updateLobby(now)
  const playing = st.ph === 'play'
  if (playing && startedRound !== st.round) { startedRound = st.round; onRoundStart() }
  if (st.ph === 'lobby' && consent !== null && phaseKey !== 'lobby' + st.round) { phaseKey = 'lobby' + st.round; if (st.round > 0) consent = null }
  if (playing) {
    const ph = phaseAt(tSec)
    const key = st.round + ph.id + ph.n
    if (key !== phaseKey) { phaseKey = key; onPhase(ph, tSec) }
    setText('hudPhase', ph.id === 'brief' ? t('phBrief') : ph.id === 'ses' ? t('phSes', { n: ph.n }) : ph.id === 'brk' ? t('phBrk', { n: ph.n }) : t('phEnd'))
    const left = Math.max(0, Math.ceil(ph.end - tSec))
    setText('hudTimer', String(Math.floor(left / 60)).padStart(2, '0') + ':' + String(left % 60).padStart(2, '0'))
    $('hudTimer').classList.toggle('hot', F.on || (ph.id === 'ses' && left <= 10))
    if (ph.id === 'end') updateResult(tSec)
    note(me < 0 ? t('observer') : $('note').textContent === t('observer') ? '' : $('note').textContent)
  } else if (st.ph === 'done') {
    $('result').classList.remove('hidden')
    updateResult(TL.DONE)
  }
  setText('corVal', String(st.cor))
  $('corBar').style.width = st.cor + '%'
  setText('sealedVal', String(st.sealed))
  setText('missedVal', String(st.missed))
  if (beds) beds.whisper.set(playing && st.cor >= 35 && !F.black ? Math.min(0.55, (st.cor - 35) / 110) : 0, 1)

  // Roster under the microphones
  const hideOthers = F.comms
  st.seats.forEach((s, i) => {
    const el = seatEls[i]
    const ai = s && s.k === 'a'
    const dead = !s || (playing && ((hideOthers && i !== me && !F.chorusOn) || (F.gone && ai)))
    el.classList.toggle('me', i === me)
    el.classList.toggle('dead', !!dead)
    el.classList.toggle('glitch', !!s && playing && ((F.glitch && ai) || (F.mode === 'iso' && F.chorusOn && i !== me)))
    el.querySelector('.meter').classList.toggle('hot', playing && F.chorusOn && i !== me && (F.mode === 'iso' || ai))
    let name = s ? s.n : t('seatEmpty')
    let tag = s && s.c !== null && playing ? camTag(s.c) : '—'
    if (s && playing && F.gone && ai) { name = t('unregistered'); tag = '—' } else if (s && dead) tag = t('noSignal')
    setText(el.querySelector('.nm'), name)
    setText(el.querySelector('.tag'), tag)
  })
  // Who watches which camera
  for (let cam = 0; cam < 4; cam++) {
    const names = []
    if (playing && !F.black) st.seats.forEach((s, i) => {
      if (!s || s.c !== cam) return
      if ((hideOthers && i !== me) || (F.gone && s.k === 'a')) return
      names.push((i === me ? '1' : '0') + s.n)
    })
    const key = names.join('|')
    if (cache['who' + cam] !== key) {
      cache['who' + cam] = key
      const box = mons[cam].querySelector('.who')
      box.textContent = ''
      for (const n of names) {
        const span = document.createElement('span')
        span.textContent = n.slice(1)
        if (n[0] === '1') span.className = 'me'
        box.appendChild(span)
      }
    }
    mons[cam].classList.toggle('focus', !!room && cam === focusCam && st.ph === 'play')
  }
  // The button
  const lock = playing && me >= 0 && st.cd && st.cd[me] ? Math.ceil((st.cd[me] - now) / 1000) : 0
  $('redBtn').classList.toggle('locked', lock > 0)
  $('btnHint').classList.toggle('locked', lock > 0)
  setText('btnHint', lock > 0 ? t('btnLocked', { s: lock }) : !playing ? '' : tSec < TL.S1 ? t('focusHint') : t('btnHint'))
  // My own level goes to the others' meters
  if (au.mic.enabled && playing && me >= 0) {
    const v = Math.round(au.mic.level() * 9)
    meterTarget[me] = v / 9
    if (v > 0 || cache.lvl !== 0) room.send({ type: 'lvl', v }, { lossy: true })
    cache.lvl = v
  }
}

function frame(ts) {
  requestAnimationFrame(frame)
  const now = serverNow()
  const playing = !!st && st.ph === 'play'
  const tSec = playing ? (now - st.t0) / 1000 : ts / 1000 + 11
  const F = finale(now)
  if (playing) runCues(F)
  if (ts - lastUi > 150) { lastUi = ts; updateUi(now, tSec, F) }
  $('black').classList.toggle('hidden', !(playing && F.black))

  const cor = st ? st.cor / 100 : 0.1
  const staticAll = Math.max(0, 1 - (ts - allStaticAt) / 1100)
  for (let cam = 0; cam < 4; cam++) {
    const focused = !playing || cam === focusCam
    if (!focused && !fxMon[cam] && !staticAll && ts - lastLow[cam] < 260) continue
    if (!playing && ts - lastLow[cam] < 70) continue
    const ang = angleAt(cam, tSec)
    if (!img.rooms[cam][ang] || !img.sp.hang || !img.scare || !img.cam5) continue
    lastLow[cam] = ts
    let anomaly = null
    if (playing && focused) {
      for (const id of Object.keys(st.an)) {
        const a = st.an[id]
        if (a.c !== cam) continue
        const rel = (now - a.s) / 1000
        const stage = rel >= 0 && rel < TL.ANG ? 1 : rel >= TL.SHOW2 && rel < TL.LIFE ? 2 : 0
        if (stage && a.a === ang) anomaly = { v: a.v, pl: a.v >= 0 ? CAT[cam][a.a][a.v] : null, stage, rel: stage === 1 ? rel : rel - TL.SHOW2 }
      }
    }
    let fx = fxMon[cam]
    if (fx) {
      fx.t = (ts - fx.at) / 1000
      if (fx.t > (fx.kind === 'miss' ? 7.2 : fx.kind === 'seal' ? 1.1 : 0.7)) fx = fxMon[cam] = null
    }
    const five = playing && F.cam5[cam]
    const c = canvases[cam]
    drawMonitor(g2d[cam], c.width, c.height, {
      img: five ? img.cam5 : img.rooms[cam][ang], sp: img.sp, scare: img.scare, focused: focused || five,
      label: five ? t('cam5') : `${camTag(cam)} ${t('cam' + cam)}`,
      clock: clockText(tSec), clockBack: clockText(-tSec * 3), blink: tSec,
      foot: five ? '' : `ANG ${ang + 1}/3`, lowText: t('low'), noise: cor + (F.on ? 0.25 : 0),
      anomaly: five ? null : anomaly,
      local: blat && blat.cam === cam && !five ? BLATANT : null, localRel: blat ? (ts - blat.at) / 1000 + 4 : 0,
      retune: Math.max(staticAll, cam === focusCam ? Math.max(0, 1 - (ts - retuneAt) / 650) : 0),
      flicker: playing && cor > 0.4 && Math.random() < 0.03 ? 0.5 : 0,
      fx: five ? null : fx, off: playing && F.black,
      texts: { osdLabel: `${camTag(cam)} ${t('osdLabel')}` },
    })
    if (playing && cam === focusCam && ang !== lastAngle) {
      if (lastAngle >= 0 && !F.black) au.sfx('click', 0.7)
      lastAngle = ang
    }
  }
  // Desk meters
  const pnow = performance.now()
  for (let i = 0; i < 4; i++) {
    if (speakUntil[i] > pnow) meterTarget[i] = Math.max(meterTarget[i], 0.35 + Math.random() * 0.6)
    meters[i] += (meterTarget[i] - meters[i]) * 0.4
    meterTarget[i] *= 0.86
    seatEls[i].querySelector('.meter i').style.width = Math.round(4 + meters[i] * 96) + '%'
  }
}

initView()
renderStatic()
resize()
requestAnimationFrame(frame)
await palcade.ready()
preload()
