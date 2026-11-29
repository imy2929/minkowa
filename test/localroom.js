// Test only: runs a copy of server.js inside the page, because the preview harness has no server rooms.
import game from './server.copy.js'
export function install() {
  const listeners = {}
  const emit = (ev, ...a) => (listeners[ev] || []).forEach((f) => f(...a))
  let offset = 0
  const ctx = {
    get now() { return Date.now() + offset }, roomStart: null, random: Math.random,
    broadcast: (d) => { const c = JSON.parse(JSON.stringify(d)); setTimeout(() => emit('message', c), 0) },
    send() {}, setPublic(v) { room.state = JSON.parse(JSON.stringify(v)); emit('state', room.state) },
    setPublicFor() {}, kick() {}, end() { emit('ended') }, setVoice(v) { sim.voice.push(v.groups.length) },
  }
  const state = game.init(ctx)
  const meP = { id: 'preview-player', name: 'Preview', color: '#4f8cff', kind: 'human' }
  const room = {
    me: meP, players: [meP], state: null, spectator: false,
    send: (d) => setTimeout(() => game.message(state, meP, JSON.parse(JSON.stringify(d)), ctx), 0),
    on: (ev, f) => { (listeners[ev] = listeners[ev] || []).push(f) },
    serverNow: () => ctx.now, end() {}, leave: async () => {},
  }
  const sim = {
    state, voice: [], room,
    warp(sec) { offset += sec * 1000 },
    to(sec) { offset += (state.t0 + sec * 1000) - ctx.now },
    addHumans(n) { for (let i = 0; i < n; i++) { const p = { id: 'x' + i, name: ['Aoi', 'Ren', 'Mio'][i], kind: 'human' }; game.join(state, p, ctx); game.message(state, p, { type: 'ready', mic: false }, ctx); sim.extra.push(p) } },
    extra: [],
    msg(i, d) { game.message(state, sim.extra[i], d, ctx) },
    spawn(cam, v) { const t = (ctx.now - state.t0) / 1000; const TLs = game.timeline; const k = Math.floor((t + TLs.CAM_OFF[cam]) / TLs.TL.ANG); state.an[state.nextId++] = { c: cam, a: k % 3, v, s: state.t0 + (k * TLs.TL.ANG - TLs.CAM_OFF[cam]) * 1000 } },
  }
  game.join(state, meP, ctx)
  setInterval(() => game.tick(state, 0.2, ctx), 200)
  window.__sim = sim
  window.__localRoom = async () => room
}
