// 第四監視室 — authoritative room logic.
// One night = 600 s: briefing, three sessions with two breaks, final report. Players each watch one of
// four cameras and seal anomalies with the red button. Seats that no person takes are played by
// Palcade bots (added by the host) or, when none can be added, by "ghost" seats run here.

const TL = {
  S1: 45, B1: 210, S2: 225, B2: 390, S3: 405, END: 570, DONE: 600,
  FIN: 420, FIN_LEN: 80, ISO_LEN: 72,
  ANG: 7, SHOW2: 21, LIFE: 28, GRACE: 2.5,
}
const CAM_OFF = [0, 2, 4, 5]
const COUNTS = [[4, 3, 4], [4, 4, 4], [3, 3, 3], [3, 3, 4]]
const ALIAS = ['minase_k', 'yukino', 'sakaki07']
const LOBBY_WAIT = 60000
const FAKE_AT = [TL.S1 + 105, TL.S2 + 88]
const IDLE_AT = [TL.S1 + 70, TL.S2 + 40, TL.S2 + 130]

const cameraInput = {
  type: 'object',
  properties: { camera: { type: 'integer', minimum: 1, maximum: 4 } },
  required: ['camera'],
  additionalProperties: false,
}
const noInput = { type: 'object', properties: {}, additionalProperties: false }

function angleAt(cam, t) {
  return ((Math.floor((t + CAM_OFF[cam]) / TL.ANG) % 3) + 3) % 3
}
function sessionOf(t) {
  if (t >= TL.S1 && t < TL.B1) return 1
  if (t >= TL.S2 && t < TL.B2) return 2
  if (t >= TL.S3 && t < TL.END) return 3
  return 0
}
function spawnWindow(t) {
  if (t < TL.B1) return { lo: TL.S1 + 6, hi: TL.B1 - TL.LIFE - 1, iv: 16, proc: 0.12, max: 2 }
  if (t < TL.B2) return { lo: TL.S2 + 4, hi: TL.B2 - TL.LIFE - 1, iv: 12, proc: 0.22, max: 3 }
  return { lo: TL.FIN + TL.FIN_LEN + 2, hi: TL.END - TL.LIFE - 1, iv: 7, proc: 0.25, max: 4 }
}
function inFinale(state, t) {
  return t >= TL.FIN && t < TL.FIN + TL.FIN_LEN
}
function isAI(seat) {
  return seat && seat.kind !== 'human'
}
function seatIndex(state, id) {
  for (let i = 0; i < 4; i++) if (state.seats[i] && state.seats[i].id === id) return i
  return -1
}
function count(state, test) {
  let n = 0
  for (const s of state.seats) if (s && test(s)) n++
  return n
}
function hostOf(state, ctx) {
  const wanted = ctx.roomStart && ctx.roomStart.hostId
  if (wanted && seatIndex(state, wanted) >= 0) return wanted
  if (state.host && seatIndex(state, state.host) >= 0 && state.seats[seatIndex(state, state.host)].kind === 'human') return state.host
  const first = state.seats.find((s) => s && s.kind === 'human')
  return first ? first.id : null
}

function resetRound(state) {
  state.cor = 0
  state.sealed = 0
  state.missed = 0
  state.falses = 0
  state.fakes = 0
  state.an = {}
  state.nextId = 1
  state.nextSpawn = 0
  state.log = []
  state.fin = null
  state.sayQ = []
  state.lastSay = 0
  state.fakeDone = [false, false]
  state.idleDone = [false, false, false]
  state.weirdDone = false
  state.ses = 0
  state.iso = false
  state.lastMissAt = 0
  for (const s of state.seats) {
    if (!s) continue
    s.cam = null
    s.cd = 0
    s.ft = [0, 0, 0, 0]
    s.ai = null
    s.clips = 0
    s.lvlAt = 0
  }
}

function makeSeat(player, kind, state) {
  const seat = {
    id: player.id, name: String(player.name || '').slice(0, 24), kind, v: -1, cam: null,
    ready: kind !== 'human', mic: false, ft: [0, 0, 0, 0], cd: 0, ai: null, clips: 0, lvlAt: 0,
  }
  if (kind !== 'human') {
    const used = state.seats.filter((s) => s && s.v >= 0).map((s) => s.v)
    seat.v = [0, 1, 2].find((v) => !used.includes(v)) ?? 0
    if (kind !== 'pal') seat.name = ALIAS[seat.v]
  }
  return seat
}

function applyVoice(state, ctx) {
  if (typeof ctx.setVoice !== 'function') return
  const ids = []
  for (const s of state.seats) if (s && (s.kind === 'human' || s.kind === 'pal')) ids.push(s.id)
  for (const id of Object.keys(state.obs)) ids.push(id)
  const key = (state.iso ? 'I' : 'R') + ids.join(',')
  if (key === state.voiceKey) return
  state.voiceKey = key
  if (state.iso) {
    ctx.setVoice({
      phase: { en: 'Line down', ja: '回線断' },
      groups: ids.map((id, i) => ({ id: 'solo' + i, label: { en: 'Line down', ja: '回線断' }, players: [id] })),
      spectators: 'none',
    })
  } else {
    ctx.setVoice({
      phase: { en: 'Monitoring room', ja: '監視室' },
      groups: [{ id: 'room', label: { en: 'Monitoring room', ja: '監視室' }, players: ids }],
      spectators: 'all',
    })
  }
}

function publish(state, ctx) {
  const an = {}
  for (const id of Object.keys(state.an)) {
    const a = state.an[id]
    an[id] = { c: a.c, a: a.a, v: a.v, s: a.s }
  }
  const cd = {}
  state.seats.forEach((s, i) => { if (s && s.cd > ctx.now) cd[i] = s.cd })
  ctx.setPublic({
    ph: state.ph, round: state.round, t0: state.t0, host: hostOf(state, ctx),
    lobbyEnd: state.lobbyEnd, cdEnd: state.cdEnd, fill: state.ph === 'fill',
    seats: state.seats.map((s) => s && { id: s.id, n: s.name, k: s.kind === 'human' ? 'h' : 'a', v: s.v, c: s.cam, r: s.ready, m: s.mic }),
    cor: state.cor, sealed: state.sealed, missed: state.missed, falses: state.falses,
    fakes: state.ph === 'done' ? state.fakes : 0,
    an, cd, log: state.log, fin: state.fin,
  })
}

function say(state, at, seat, line) {
  state.sayQ.push({ t: at, s: seat, l: line })
}
function aiSeats(state) {
  const out = []
  state.seats.forEach((s, i) => { if (isAI(s)) out.push(i) })
  return out
}
function pick(list, ctx) {
  return list[Math.floor(ctx.random() * list.length)]
}

function beginFill(state, ctx) {
  state.ph = 'fill'
  state.fillUntil = ctx.now + 4000
  state.cdEnd = 0
}

function startPlay(state, ctx) {
  // Seats nobody took are played from here, so the room always has four watchers.
  for (let i = 0; i < 4; i++) {
    if (!state.seats[i]) state.seats[i] = makeSeat({ id: 'ghost:' + state.round + ':' + i, name: '' }, 'ghost', state)
  }
  resetRound(state)
  state.ph = 'play'
  state.t0 = ctx.now
  state.round++
  const ais = aiSeats(state)
  ais.forEach((i, n) => say(state, state.t0 + (TL.S1 + 5 + n * 4.5) * 1000, i, 'greet'))
  applyVoice(state, ctx)
}

function toLobby(state, ctx) {
  for (let i = 0; i < 4; i++) if (state.seats[i] && state.seats[i].kind === 'ghost') state.seats[i] = null
  resetRound(state)
  for (const s of state.seats) if (s) s.mic = false // recording is asked again every night
  state.ph = 'lobby'
  state.t0 = 0
  state.lobbyEnd = ctx.now + LOBBY_WAIT
  state.cdEnd = ctx.now + 8000
  applyVoice(state, ctx)
}

function visible(a, now) {
  const rel = (now - a.s) / 1000
  return (rel >= 0 && rel < TL.ANG + TL.GRACE) || (rel >= TL.SHOW2 && rel < TL.LIFE)
}
function stageOf(a, now) {
  const rel = (now - a.s) / 1000
  if (rel >= 0 && rel < TL.ANG) return 1
  if (rel >= TL.SHOW2 && rel < TL.LIFE) return 2
  return 0
}

function addLog(state, entry) {
  state.log.push(entry)
  if (state.log.length > 12) state.log.shift()
}

function doReport(state, idx, ctx) {
  const seat = state.seats[idx]
  if (state.ph !== 'play' || !seat || seat.cam === null) return
  const t = (ctx.now - state.t0) / 1000
  if (!sessionOf(t) || ctx.now < seat.cd) return
  if (inFinale(state, t)) return
  let hit = null
  for (const id of Object.keys(state.an)) {
    const a = state.an[id]
    if (a.c === seat.cam && visible(a, ctx.now)) { hit = id; break }
  }
  if (hit) {
    const a = state.an[hit]
    delete state.an[hit]
    state.sealed++
    state.cor = Math.max(0, state.cor - 2)
    ctx.broadcast({ e: 'seal', c: a.c, a: a.a, v: a.v, by: idx })
    const silent = state.fin && state.fin.m === 'mim' && t >= TL.FIN
    if (!silent) {
      if (isAI(seat)) {
        if (ctx.random() < 0.55) say(state, ctx.now + 500, idx, 'seal')
      } else {
        const ais = aiSeats(state)
        if (ais.length && ctx.random() < 0.35) say(state, ctx.now + 900, pick(ais, ctx), 'praise')
      }
    }
  } else {
    state.falses++
    state.cor = Math.min(100, state.cor + 3)
    seat.cd = ctx.now + 5000
    ctx.broadcast({ e: 'false', c: seat.cam, by: idx })
  }
}

function act(state, idx, data, ctx) {
  const seat = state.seats[idx]
  if (!seat || !data) return
  if (data.type === 'focus') {
    let cam = Number.isInteger(data.camera) ? data.camera - 1 : data.cam
    if (!Number.isInteger(cam) || cam < 0 || cam > 3) return
    if (state.ph === 'play') seat.cam = cam
  } else if (data.type === 'report') {
    doReport(state, idx, ctx)
  }
}

/** What a bot, a pal that is not being driven, or a ghost seat does next. */
function decide(state, idx, ctx) {
  const seat = state.seats[idx]
  if (state.ph !== 'play' || !seat) return undefined
  const now = ctx.now
  const t = (now - state.t0) / 1000
  if (!seat.ai) seat.ai = { next: 0, seen: {}, hit: null }
  const ai = seat.ai
  if (now < ai.next) return undefined
  ai.next = now + 700 + ctx.random() * 600
  if (seat.cam === null) {
    const load = [0, 0, 0, 0]
    for (const s of state.seats) if (s && s.cam !== null) load[s.cam]++
    let best = 0
    for (let c = 1; c < 4; c++) if (load[c] < load[best]) best = c
    return { type: 'focus', camera: best + 1 }
  }
  if (!sessionOf(t) || inFinale(state, t)) return undefined
  if (ai.hit) {
    const a = state.an[ai.hit.id]
    if (!a || a.c !== seat.cam) ai.hit = null
    else if (now >= ai.hit.at) {
      if (visible(a, now)) { ai.hit = null; return { type: 'report' } }
      if (stageOf(a, now) === 0) ai.hit = null
    }
    return undefined
  }
  for (const id of Object.keys(state.an)) {
    const a = state.an[id]
    if (a.c !== seat.cam) continue
    const stage = stageOf(a, now)
    if (stage && ai.seen[id] !== stage) {
      ai.seen[id] = stage
      if (ctx.random() < (stage === 1 ? 0.5 : 0.85)) ai.hit = { id, at: now + 1800 + ctx.random() * 2800 }
    }
    return undefined
  }
  // Nothing on my camera: now and then cover a camera nobody is watching.
  if (ctx.random() < 0.04) {
    const load = [0, 0, 0, 0]
    for (const s of state.seats) if (s && s.cam !== null) load[s.cam]++
    if (load[seat.cam] > 1) {
      const free = [0, 1, 2, 3].filter((c) => load[c] === 0)
      if (free.length) return { type: 'focus', camera: pick(free, ctx) + 1 }
    }
  }
  return undefined
}

function blameFor(state, cam, humansFirst) {
  let best = -1
  let bestT = 3
  const pass = (wantHuman) => {
    state.seats.forEach((s, i) => {
      if (!s || (wantHuman && s.kind !== 'human')) return
      const v = s.ft[cam] + (s.cam === cam ? 1000 : 0)
      if (v > bestT) { bestT = v; best = i }
    })
  }
  if (humansFirst) pass(true)
  if (best < 0) pass(false)
  return best
}

function missEvent(state, ctx, a, fake) {
  const t = (ctx.now - state.t0) / 1000
  const blame = fake ? a.bl : blameFor(state, a.c, false)
  state.missed++
  if (fake) state.fakes++
  state.cor = Math.min(100, state.cor + (fake ? 6 : 12))
  state.lastMissAt = ctx.now
  const entry = { c: a.c, a: a.a, v: a.v, bl: blame, n: sessionOf(t) || state.ses }
  if (fake) entry.fk = 1
  addLog(state, entry)
  ctx.broadcast({ e: 'miss', c: a.c, a: a.a, v: a.v, bl: blame, fk: fake ? 1 : 0 })
  const silent = state.fin && state.fin.m === 'mim' && t >= TL.FIN
  const ais = aiSeats(state).filter((i) => i !== blame)
  if (silent || !ais.length) return
  const blamedHuman = blame >= 0 && state.seats[blame] && state.seats[blame].kind === 'human'
  if (fake && blamedHuman) {
    ais.slice(0, 2).forEach((i, n) => say(state, ctx.now + 2600 + n * 4200, i, 'blame'))
  } else if (ctx.random() < 0.75) {
    say(state, ctx.now + 2600, pick(ais, ctx), 'miss')
  }
}

function fakeMiss(state, ctx, t) {
  // A miss that never happened: nothing was on screen. It is pinned on whoever watched that camera most.
  const busy = {}
  for (const id of Object.keys(state.an)) busy[state.an[id].c] = true
  let cam = -1
  let blame = -1
  let bestT = -1
  for (let c = 0; c < 4; c++) {
    if (busy[c]) continue
    const b = blameFor(state, c, true)
    if (b < 0) continue
    const human = state.seats[b].kind === 'human' ? 100000 : 0
    const v = human + state.seats[b].ft[c]
    if (v > bestT) { bestT = v; cam = c; blame = b }
  }
  if (cam < 0) return false
  const ang = angleAt(cam, t)
  const v = Math.floor(ctx.random() * COUNTS[cam][ang])
  missEvent(state, ctx, { c: cam, a: ang, v, bl: blame }, true)
  return true
}

function spawn(state, ctx, t) {
  if (ctx.now < state.nextSpawn) return
  const w = spawnWindow(t)
  state.nextSpawn = ctx.now + 1000
  if (!sessionOf(t)) return
  const busy = {}
  let active = 0
  for (const id of Object.keys(state.an)) { busy[state.an[id].c] = true; active++ }
  if (active >= w.max) return
  const free = [0, 1, 2, 3].filter((c) => !busy[c])
  if (!free.length) return
  const cam = pick(free, ctx)
  const k = Math.ceil((t + 1 + CAM_OFF[cam]) / TL.ANG)
  const s = k * TL.ANG - CAM_OFF[cam]
  if (s < w.lo || s > w.hi) return
  const ang = ((k % 3) + 3) % 3
  const v = ctx.random() < w.proc ? -(1 + Math.floor(ctx.random() * 3)) : Math.floor(ctx.random() * COUNTS[cam][ang])
  state.an[state.nextId++] = { c: cam, a: ang, v, s: state.t0 + s * 1000 }
  state.nextSpawn = ctx.now + w.iv * (0.7 + 0.6 * ctx.random()) * 1000
}

function tickPlay(state, dt, ctx) {
  const now = ctx.now
  const t = (now - state.t0) / 1000
  if (t >= TL.DONE) {
    state.ph = 'done'
    state.an = {}
    state.iso = false
    state.lobbyEnd = 0
    state.cdEnd = 0
    applyVoice(state, ctx)
    ctx.end()
    return
  }
  const ses = sessionOf(t)
  if (ses && ses !== state.ses) {
    state.ses = ses
    for (const s of state.seats) if (s) s.ft = [0, 0, 0, 0]
    state.nextSpawn = now + (ses === 3 ? 0 : 5000)
  }
  if (!state.fin && t >= TL.FIN - 15) {
    state.fin = { m: aiSeats(state).length ? 'mim' : 'iso', s: state.t0 + TL.FIN * 1000 }
  }
  if (state.fin && state.fin.m === 'mim' && !state.weirdDone && t >= TL.FIN - 12) {
    state.weirdDone = true
    aiSeats(state).forEach((i, n) => say(state, now + n * 4000, i, 'weird'))
  }
  const iso = !!state.fin && state.fin.m === 'iso' && t >= TL.FIN && t < TL.FIN + TL.ISO_LEN
  if (iso !== state.iso) {
    state.iso = iso
    applyVoice(state, ctx)
  }
  if (ses) for (const s of state.seats) if (s && s.cam !== null) s.ft[s.cam] += dt

  for (let i = 0; i < 4; i++) {
    const s = state.seats[i]
    if (s && s.kind === 'ghost') {
      const action = decide(state, i, ctx)
      if (action) act(state, i, action, ctx)
    }
  }

  if (t >= TL.FIN - 1 && t < TL.FIN + TL.FIN_LEN) {
    state.an = {}
  } else {
    for (const id of Object.keys(state.an)) {
      const a = state.an[id]
      if (now >= a.s + TL.LIFE * 1000) {
        delete state.an[id]
        missEvent(state, ctx, a, false)
      }
    }
    spawn(state, ctx, t)
  }

  for (let i = 0; i < FAKE_AT.length; i++) {
    if (!state.fakeDone[i] && t >= FAKE_AT[i] && t < FAKE_AT[i] + 25 && now - state.lastMissAt > 9000) {
      if (fakeMiss(state, ctx, t)) state.fakeDone[i] = true
    }
  }
  for (let i = 0; i < IDLE_AT.length; i++) {
    if (!state.idleDone[i] && t >= IDLE_AT[i]) {
      state.idleDone[i] = true
      const ais = aiSeats(state)
      if (ais.length) say(state, now, ais[i % ais.length], 'idle')
    }
  }

  // Spoken lines of the AI seats, one at a time.
  const mute = state.fin && state.fin.m === 'mim' && t >= TL.FIN
  if (mute) state.sayQ = []
  if (state.sayQ.length && now - state.lastSay > 3000) {
    let at = -1
    for (let i = 0; i < state.sayQ.length; i++) if (state.sayQ[i].t <= now && (at < 0 || state.sayQ[i].t < state.sayQ[at].t)) at = i
    if (at >= 0) {
      const q = state.sayQ.splice(at, 1)[0]
      if (isAI(state.seats[q.s]) && now - q.t < 9000) {
        state.lastSay = now
        ctx.broadcast({ e: 'say', s: q.s, l: q.l })
      }
    }
  }
}

function tickLobby(state, ctx) {
  const now = ctx.now
  const humans = count(state, (s) => s.kind === 'human')
  const others = count(state, (s) => s.kind !== 'human')
  if (!humans && !others) { state.lobbyEnd = 0; state.cdEnd = 0; state.botOnly = 0; return }
  if (!humans) {
    // A room of bots only (a relay with nobody playing) starts by itself.
    if (!state.botOnly) state.botOnly = now
    if (now - state.botOnly > 3000) beginFill(state, ctx)
    return
  }
  state.botOnly = 0
  if (!state.lobbyEnd) state.lobbyEnd = now + LOBBY_WAIT
  const allReady = count(state, (s) => s.kind === 'human' && !s.ready) === 0
  if (allReady && !state.cdEnd) state.cdEnd = now + (humans + others >= 4 ? 5000 : 10000)
  if (!allReady && state.cdEnd && state.round === 0) state.cdEnd = 0
  if ((state.cdEnd && now >= state.cdEnd) || now >= state.lobbyEnd) beginFill(state, ctx)
}

export default {
  maxPlayers: 4,
  tickRate: 5,
  immediateMessages: true,
  voice: 'managed',
  timeline: { TL, CAM_OFF, COUNTS },

  instructions:
    'Co-op horror watch, 10 minutes. Four cameras (1-4) show an empty apartment; each watcher sees one camera clearly. ' +
    'Focus a camera nobody else watches (view.cameras[].watchedBy). When view.anomalyOnYourCamera is true, send report at once to seal it; ' +
    'a report with no anomaly is a false alarm and locks your button for 5 seconds (view.buttonLockedSeconds). ' +
    'Missed anomalies raise view.corruption. Only act while view.phase is "session".',

  actions: {
    focus: { description: 'Watch one camera (1-4). Pick one that no other watcher covers.', input: cameraInput },
    report: { description: 'Press the red button to seal the anomaly on the camera you are watching.', input: noInput },
  },

  init(ctx) {
    const state = { ph: 'lobby', round: 0, seats: [null, null, null, null], obs: {}, host: null, lobbyEnd: 0, cdEnd: 0, fillUntil: 0, t0: 0, botOnly: 0, voiceKey: '' }
    resetRound(state)
    return state
  },

  join(state, player, ctx) {
    const kind = player.kind === 'bot' || player.kind === 'pal' ? player.kind : 'human'
    let idx = seatIndex(state, player.id)
    if (idx < 0) {
      idx = state.seats.indexOf(null)
      if (state.ph === 'play' && kind === 'human') {
        const t = (ctx.now - state.t0) / 1000
        const ghost = state.seats.findIndex((s) => s && s.kind === 'ghost')
        if (ghost >= 0 && t < TL.FIN - 20) idx = ghost
      }
      if (idx < 0) {
        state.obs[player.id] = 1
      } else {
        const old = state.seats[idx]
        const seat = makeSeat(player, kind, state)
        if (old) seat.cam = old.cam
        if (state.ph !== 'lobby') seat.ready = true
        state.seats[idx] = seat
        if (state.ph === 'lobby' && kind === 'human' && state.round === 0) state.cdEnd = 0
      }
    }
    if (kind === 'human' && !state.host) state.host = player.id
    if (state.ph === 'lobby' && !state.lobbyEnd) state.lobbyEnd = ctx.now + LOBBY_WAIT
    applyVoice(state, ctx)
    publish(state, ctx)
  },

  leave(state, player, ctx) {
    delete state.obs[player.id]
    const idx = seatIndex(state, player.id)
    if (idx >= 0) state.seats[idx] = null
    if (state.host === player.id) state.host = null
    if (state.ph !== 'play' && !count(state, (s) => s.kind === 'human')) {
      // Nobody left to play again with: back to an empty waiting room.
      for (let i = 0; i < 4; i++) if (state.seats[i] && state.seats[i].kind === 'ghost') state.seats[i] = null
      state.ph = 'lobby'
      state.lobbyEnd = 0
      state.cdEnd = 0
    }
    applyVoice(state, ctx)
    publish(state, ctx)
  },

  message(state, player, data, ctx) {
    if (!data || typeof data !== 'object') return
    state.viewNow = ctx.now
    const idx = seatIndex(state, player.id)
    if (idx < 0) return
    const seat = state.seats[idx]
    const host = hostOf(state, ctx) === player.id
    switch (data.type) {
      case 'ready':
        seat.ready = true
        seat.mic = !!data.mic
        break
      case 'mic':
        seat.mic = !!data.on
        break
      case 'start':
        if (host && state.ph === 'lobby') beginFill(state, ctx)
        break
      case 'fillfail':
        if (host && state.ph === 'fill') state.fillUntil = ctx.now
        break
      case 'again':
        if (host && state.ph === 'done') toLobby(state, ctx)
        break
      case 'focus':
      case 'report':
        act(state, idx, data, ctx)
        break
      case 'lvl': {
        // Microphone level for the desk meters. Nothing is relayed while the lines are cut.
        if (state.iso || ctx.now - seat.lvlAt < 180) return
        seat.lvlAt = ctx.now
        const v = Math.max(0, Math.min(9, data.v | 0))
        ctx.broadcast({ e: 'lvl', s: idx, v }, { lossy: true })
        return
      }
      case 'clip': {
        // A short reaction a consenting player recorded, passed on in pieces and never kept here.
        if (!seat.mic || state.ph !== 'play') return
        if (typeof data.d !== 'string' || data.d.length > 4200) return
        if (!Number.isInteger(data.i) || !Number.isInteger(data.n) || data.n > 12 || data.i < 0 || data.i >= data.n) return
        if (++seat.clips > 60) return
        ctx.broadcast({ e: 'clip', s: idx, k: String(data.k).slice(0, 12), i: data.i, n: data.n, d: data.d, m: String(data.m || '').slice(0, 40) })
        return
      }
      default:
        return
    }
    publish(state, ctx)
  },

  tick(state, dt, ctx) {
    state.viewNow = ctx.now
    if (state.ph === 'lobby') tickLobby(state, ctx)
    else if (state.ph === 'fill') {
      if (state.seats.indexOf(null) < 0 || ctx.now >= state.fillUntil) startPlay(state, ctx)
    } else if (state.ph === 'play') tickPlay(state, dt, ctx)
    publish(state, ctx)
  },

  view(state, player) {
    const idx = seatIndex(state, player.id)
    const seat = idx >= 0 ? state.seats[idx] : null
    const now = state.viewNow || 0
    const t = state.ph === 'play' ? (now - state.t0) / 1000 : 0
    const ses = state.ph === 'play' ? sessionOf(t) : 0
    let onMine = false
    if (seat && seat.cam !== null) {
      for (const id of Object.keys(state.an)) {
        const a = state.an[id]
        if (a.c === seat.cam && stageOf(a, now)) onMine = true
      }
    }
    return {
      phase: state.ph !== 'play' ? state.ph : ses && !inFinale(state, t) ? 'session' : 'wait',
      session: ses,
      yourCamera: seat && seat.cam !== null ? seat.cam + 1 : null,
      anomalyOnYourCamera: onMine,
      buttonLockedSeconds: seat ? Math.max(0, Math.ceil((seat.cd - now) / 1000)) : 0,
      cameras: [0, 1, 2, 3].map((c) => ({
        camera: c + 1,
        watchedBy: state.seats.filter((s) => s && s.cam === c).map((s) => s.name),
      })),
      corruption: state.cor, sealed: state.sealed, missed: state.missed,
    }
  },

  bot(state, player, ctx) {
    state.viewNow = ctx.now
    const idx = seatIndex(state, player.id)
    if (idx < 0) return undefined
    return decide(state, idx, ctx)
  },
}
