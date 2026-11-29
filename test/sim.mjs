// Reproducible playtests of server.js: node test/sim.mjs
import game from '../server.js'
import { TL, CAM_OFF, COUNTS } from '../js/catalog.js'
import assert from 'node:assert/strict'

assert.deepEqual(game.timeline.TL, TL)
assert.deepEqual(game.timeline.CAM_OFF, CAM_OFF)
assert.deepEqual(game.timeline.COUNTS, COUNTS)

function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }

function run({ seed, humans = 0, bots = 0, dtMs = () => 200, humanSkill = 0.7, rounds = 1, label }) {
  const random = rng(seed)
  const ev = { seal: 0, miss: 0, fake: 0, false: 0, say: {}, ended: 0, voice: [], pub: null }
  const ctx = {
    now: 1000, roomStart: null, random,
    broadcast(d) { if (d.e === 'miss') { ev.miss++; if (d.fk) ev.fake++ } else if (d.e === 'say') ev.say[d.l] = (ev.say[d.l] || 0) + 1; else if (ev[d.e] !== undefined) ev[d.e]++ },
    send() {}, setPublic(v) { ev.pub = v; assert.ok(JSON.stringify(v).length < 20000) }, setPublicFor() {}, kick() {},
    end() { ev.ended++ }, setVoice(v) { ev.voice.push(v.groups.length) },
  }
  const state = game.init(ctx)
  const H = Array.from({ length: humans }, (_, i) => ({ id: 'h' + i, name: 'Human' + i, color: '#fff', kind: 'human' }))
  const B = Array.from({ length: bots }, (_, i) => ({ id: 'bot:' + i, name: 'Bot' + i, color: '#fff', kind: 'bot' }))
  for (const h of H) { game.join(state, h, ctx); game.message(state, h, { type: 'ready', mic: false }, ctx) }
  for (const b of B) game.join(state, b, ctx)
  const hr = rng(seed + 99)
  for (let round = 0; round < rounds; round++) {
    const want = round + 1
    let steps = 0
    const plan = {}
    while (ev.ended < want) {
      assert.ok(++steps < 20000, 'round did not finish')
      const dt = dtMs(steps)
      ctx.now += dt
      for (const b of B) {
        const a = game.bot(state, b, ctx)
        if (a !== undefined) { assert.ok(a.type === 'focus' || a.type === 'report'); game.message(state, b, a, ctx) }
      }
      // People: take camera = seat index, press when an anomaly shows (with some skill), sometimes falsely.
      H.forEach((h, i) => {
        const v = game.view(state, h)
        JSON.stringify(v)
        if (state.ph !== 'play') return
        if (v.yourCamera === null) game.message(state, h, { type: 'focus', cam: i }, ctx)
        else if (v.phase === 'session') {
          if (v.anomalyOnYourCamera && !plan[i]) plan[i] = hr() < humanSkill ? ctx.now + 1500 + hr() * 2500 : Infinity
          if (!v.anomalyOnYourCamera) plan[i] = 0
          if (plan[i] && ctx.now >= plan[i]) { game.message(state, h, { type: 'report' }, ctx); plan[i] = Infinity }
          if (hr() < 0.0008) game.message(state, h, { type: 'report' }, ctx)
        }
      })
      game.tick(state, dt / 1000, ctx)
      assert.ok(JSON.stringify(state).length < 200000)
    }
    assert.equal(state.ph, 'done')
    assert.ok(Math.abs((ctx.now - state.t0) / 1000 - TL.DONE) < 1.5, 'ends at 10 minutes')
    assert.equal(Object.keys(state.an).length, 0)
    const p = ev.pub
    console.log(`${label} seed=${seed} round=${round + 1}: sealed=${p.sealed} missed=${p.missed} (fake ${p.fakes}) false=${p.falses} cor=${p.cor} fin=${p.fin.m} say=${JSON.stringify(ev.say)} voiceCalls=${ev.voice.join('/')}`)
    assert.ok(p.sealed + p.missed >= 18, 'enough anomalies in a night')
    assert.equal(p.fakes, 2)
    assert.equal(p.fin.m, humans === 4 ? 'iso' : 'mim')
    if (round + 1 < rounds) {
      game.message(state, H[0], { type: 'again' }, ctx)
      assert.equal(state.ph, 'lobby')
      assert.equal(state.sealed, 0); assert.equal(state.log.length, 0)
      assert.ok(state.seats.every((s) => !s || s.kind !== 'ghost'))
    }
  }
  return ev
}

for (const seed of [1, 2, 3]) run({ seed, bots: 4, label: 'all bots' })
run({ seed: 4, humans: 1, label: '1 human + ghosts' })
run({ seed: 5, humans: 2, bots: 2, label: '2 humans + 2 bots', rounds: 2 })
const iso = run({ seed: 6, humans: 4, label: '4 humans' })
assert.ok(iso.voice.includes(4) && iso.voice.at(-1) === 1, 'lines are cut one each, then restored')
run({ seed: 7, humans: 3, bots: 1, dtMs: () => 60, label: '60 ms steps' })
const vr = rng(8)
run({ seed: 8, humans: 2, bots: 1, dtMs: () => 40 + Math.floor(vr() * 400), label: 'variable steps' })
// A bot joining and leaving in the waiting room, and a late person taking a ghost seat
{
  const ctx = { now: 0, roomStart: null, random: rng(9), broadcast() {}, send() {}, setPublic() {}, end() {}, setVoice() {} }
  const st = game.init(ctx)
  const h = { id: 'h', name: 'H', kind: 'human' }, b = { id: 'bot:x', name: 'B', kind: 'bot' }, late = { id: 'late', name: 'L', kind: 'human' }
  game.join(st, h, ctx); game.join(st, b, ctx); game.leave(st, b, ctx)
  assert.equal(st.seats.filter(Boolean).length, 1)
  game.message(st, h, { type: 'start' }, ctx)
  for (let i = 0; i < 40; i++) { ctx.now += 200; game.tick(st, 0.2, ctx) }
  assert.equal(st.ph, 'play'); assert.equal(st.seats.filter((s) => s.kind === 'ghost').length, 3)
  game.join(st, late, ctx)
  assert.equal(st.seats.filter((s) => s.kind === 'ghost').length, 2)
  game.leave(st, h, ctx); game.leave(st, late, ctx)
  console.log('join/leave ok')
}
console.log('ALL OK')
