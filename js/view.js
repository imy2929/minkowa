// Drawing one surveillance monitor on a 2D canvas.
import { PROC } from './catalog.js'

const OSD_FONT = '"DotGothic16", "Zen Kaku Gothic New", monospace'
const noise = []
let scan = null
const low = document.createElement('canvas')
low.width = 56
low.height = 32
const lowCtx = low.getContext('2d')

export function initView() {
  for (let n = 0; n < 4; n++) {
    const c = document.createElement('canvas')
    c.width = c.height = 192
    const g = c.getContext('2d')
    const d = g.createImageData(192, 192)
    for (let i = 0; i < d.data.length; i += 4) {
      const v = Math.random() * 255
      d.data[i] = v * 0.9
      d.data[i + 1] = v
      d.data[i + 2] = v * 0.9
      d.data[i + 3] = 255
    }
    g.putImageData(d, 0, 0)
    noise.push(c)
  }
  scan = document.createElement('canvas')
  scan.width = 4
  scan.height = 4
  const s = scan.getContext('2d')
  s.fillStyle = 'rgba(0,0,0,0.28)'
  s.fillRect(0, 0, 4, 1)
}

function grain(g, w, h, alpha) {
  if (alpha <= 0) return
  const n = noise[(Math.random() * noise.length) | 0]
  const s = Math.max(1, Math.round(w / 420))
  const ox = (Math.random() * 192) | 0
  const oy = (Math.random() * 192) | 0
  g.save()
  g.globalAlpha = Math.min(1, alpha)
  g.imageSmoothingEnabled = false
  for (let y = -oy * s; y < h; y += 192 * s) for (let x = -ox * s; x < w; x += 192 * s) g.drawImage(n, x, y, 192 * s, 192 * s)
  g.restore()
}

function scanlines(g, w, h) {
  g.save()
  g.fillStyle = g.createPattern(scan, 'repeat')
  g.fillRect(0, 0, w, h)
  const v = g.createRadialGradient(w / 2, h / 2, h * 0.35, w / 2, h / 2, w * 0.72)
  v.addColorStop(0, 'rgba(0,0,0,0)')
  v.addColorStop(1, 'rgba(0,0,0,0.6)')
  g.fillStyle = v
  g.fillRect(0, 0, w, h)
  g.restore()
}

const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))

/** One catalogued apparition. stage 1 = first showing (faint), 2 = second showing (plain to see). rel = seconds into the showing. */
export function drawPlacement(g, w, h, pl, stage, rel, sp) {
  const strong = stage === 2
  const fade = ease(rel / (strong ? 1.2 : 3.5))
  const wob = Math.sin(rel * 1.7)
  g.save()
  if (pl.k === 'stand' || pl.k === 'shadow') {
    const img = pl.k === 'shadow' ? sp.shadow : sp.stand
    const hh = pl.h * h * (strong ? 1.12 : 1)
    const ww = (hh * img.width) / img.height
    const dx = pl.k === 'shadow' ? (rel - 3.5) * 0.008 * w : 0
    g.globalAlpha = fade * (pl.k === 'shadow' ? (strong ? 0.72 : 0.42) : strong ? 0.92 : 0.5)
    g.translate(pl.x * w + dx, pl.y * h)
    g.rotate(wob * 0.012)
    g.drawImage(img, -ww / 2, -hh, ww, hh)
  } else if (pl.k === 'face') {
    const hh = pl.h * h * (strong ? 1.25 : 1)
    const ww = (hh * sp.face.width) / sp.face.height
    g.globalAlpha = fade * (strong ? 0.9 : 0.45)
    g.translate(pl.x * w, pl.y * h + (1 - fade) * hh * 0.25)
    g.drawImage(sp.face, -ww / 2, -hh / 2, ww, hh)
  } else if (pl.k === 'crawl') {
    const hh = pl.h * h * (strong ? 1.25 : 1)
    const ww = (hh * sp.crawl.width) / sp.crawl.height
    g.globalAlpha = fade * (strong ? 0.94 : 0.55)
    g.translate(pl.x * w + Math.sin(rel * 5) * w * 0.003, pl.y * h + rel * h * (strong ? 0.012 : 0.004))
    g.drawImage(sp.crawl, -ww / 2, -hh, ww, hh)
  } else if (pl.k === 'hand') {
    const hh = pl.h * h * (strong ? 1.3 : 1)
    const ww = (hh * sp.hand.width) / sp.hand.height
    const out = ease(rel / (strong ? 1.5 : 5)) * (strong ? 1 : 0.62)
    g.globalAlpha = strong ? 0.95 : 0.7
    g.translate(pl.x * w, pl.y * h)
    if (pl.f) g.scale(-1, 1)
    // The arm slides out of the edge it hides behind.
    g.beginPath()
    g.rect(0, -hh, ww, hh * 2)
    g.clip()
    g.drawImage(sp.hand, -ww * (1 - out), -hh / 2 + wob * hh * 0.03, ww, hh)
  } else if (pl.k === 'hang') {
    const hh = pl.h * h * (strong ? 1.2 : 1)
    const ww = (hh * sp.hang.width) / sp.hang.height
    g.globalAlpha = fade * (strong ? 0.92 : 0.5)
    g.translate(pl.x * w, pl.y * h - hh * 0.08)
    g.rotate(wob * 0.035)
    g.drawImage(sp.hang, -ww / 2, -(1 - fade) * hh * 0.5, ww, hh)
  }
  g.restore()
}

function placementBox(pl, w, h) {
  const hh = pl.h * h
  if (pl.k === 'face') return { x: pl.x * w, y: pl.y * h, r: hh * 0.75 }
  if (pl.k === 'hang') return { x: pl.x * w, y: pl.y * h + hh * 0.5, r: hh * 0.62 }
  if (pl.k === 'hand') return { x: pl.x * w + (pl.f ? -1 : 1) * hh * 0.5, y: pl.y * h, r: hh * 0.8 }
  return { x: pl.x * w, y: pl.y * h - hh * 0.5, r: hh * 0.62 }
}

function osd(g, w, h, o) {
  const fs = Math.max(9, h * 0.05)
  g.save()
  g.font = `${fs}px ${OSD_FONT}`
  g.textBaseline = 'top'
  g.shadowColor = 'rgba(0,0,0,0.9)'
  g.shadowBlur = 3
  g.fillStyle = o.color || 'rgba(232,240,234,0.92)'
  const pad = h * 0.045
  if (o.rec && Math.floor(o.blink * 1.2) % 2 === 0) {
    g.beginPath()
    g.arc(pad + fs * 0.3, pad + fs * 0.5, fs * 0.28, 0, 7)
    g.fill()
  }
  g.fillText(o.label, pad + (o.rec ? fs * 0.9 : 0), pad)
  if (o.clock) {
    g.textAlign = 'right'
    g.fillText(o.clock, w - pad, pad)
  }
  g.textAlign = 'left'
  g.textBaseline = 'bottom'
  if (o.foot) g.fillText(o.foot, pad, h - pad)
  if (o.footRight) {
    g.textAlign = 'right'
    g.fillText(o.footRight, w - pad, h - pad)
  }
  g.restore()
}

function cover(g, img, w, h, zoom = 1, flip = false, rot = 0) {
  g.save()
  g.translate(w / 2, h / 2)
  if (rot) g.rotate(rot)
  g.scale(flip ? -zoom : zoom, zoom)
  g.drawImage(img, -w / 2, -h / 2, w, h)
  g.restore()
}

/**
 * o: { img, sp, focused, label, clock, foot, noise, anomaly: { v, pl, stage, rel } | null,
 *      retune (0..1), fx: { kind, t, ... } | null, texts, off }
 */
export function drawMonitor(g, w, h, o) {
  g.setTransform(1, 0, 0, 1, 0, 0)
  g.globalAlpha = 1
  if (o.off) {
    g.fillStyle = '#020403'
    g.fillRect(0, 0, w, h)
    grain(g, w, h, 0.05)
    return
  }
  const fx = o.fx
  // A missed anomaly breaks through, then the tape is wound back to show what was there.
  if (fx && fx.kind === 'miss') {
    if (fx.t < 2.2) {
      const k = fx.t / 2.2
      g.fillStyle = '#000'
      g.fillRect(0, 0, w, h)
      g.save()
      const z = 1.05 + k * 0.5
      const sx = (Math.random() - 0.5) * w * 0.05
      const sy = (Math.random() - 0.5) * h * 0.05
      g.translate(sx, sy)
      cover(g, o.scare, w, h, z)
      g.restore()
      for (let i = 0; i < 5; i++) {
        const y = Math.random() * h
        const hh = h * (0.02 + Math.random() * 0.07)
        g.drawImage(g.canvas, 0, y, w, hh, (Math.random() - 0.5) * w * 0.2, y, w, hh)
      }
      g.fillStyle = `rgba(200,10,0,${0.25 + 0.25 * Math.sin(fx.t * 40)})`
      g.fillRect(0, 0, w, h)
      if (fx.t < 0.12) {
        g.fillStyle = '#fff'
        g.fillRect(0, 0, w, h)
      }
      grain(g, w, h, 0.45)
      scanlines(g, w, h)
      osd(g, w, h, { label: o.label, clock: '--:--:--', rec: false, color: '#ff4a3d', blink: 0, footRight: fx.texts.missed })
      return
    }
    g.fillStyle = '#000'
    g.fillRect(0, 0, w, h)
    cover(g, fx.img, w, h)
    const rt = fx.t - 2.2
    if (fx.pl) {
      drawPlacement(g, w, h, fx.pl, 2, 6, o.sp)
      const b = placementBox(fx.pl, w, h)
      g.save()
      g.strokeStyle = `rgba(255,50,40,${0.6 + 0.4 * Math.sin(rt * 9)})`
      g.lineWidth = Math.max(2, h * 0.008)
      g.beginPath()
      g.arc(b.x, b.y, Math.max(h * 0.09, b.r) * (1 + 0.5 * Math.max(0, 1 - rt * 2.5)), 0, 7)
      g.stroke()
      g.restore()
    }
    grain(g, w, h, 0.2)
    scanlines(g, w, h)
    // rewind bars
    g.fillStyle = 'rgba(255,255,255,0.08)'
    const by = ((rt * 0.6) % 1) * h
    g.fillRect(0, by, w, h * 0.04)
    osd(g, w, h, { label: fx.texts.replay, clock: fx.texts.omen, rec: false, color: '#ff5a4a', blink: 0, footRight: fx.texts.blame })
    return
  }

  if (!o.focused) {
    // Low band: a few blocks of picture under heavy noise. Nothing can be made out here.
    lowCtx.drawImage(o.img, 0, 0, low.width, low.height)
    g.imageSmoothingEnabled = false
    g.drawImage(low, 0, 0, w, h)
    g.imageSmoothingEnabled = true
    g.fillStyle = 'rgba(0,6,3,0.45)'
    g.fillRect(0, 0, w, h)
    grain(g, w, h, 0.42 + o.noise * 0.3)
    scanlines(g, w, h)
    osd(g, w, h, { label: o.label, clock: o.clock, rec: true, blink: o.blink, footRight: o.lowText, color: 'rgba(200,214,205,0.7)' })
    return
  }

  const an = o.anomaly
  let zoom = 1
  let flip = false
  let rot = 0
  let label = o.label
  let clock = o.clock
  let rec = true
  if (an && an.v < 0) {
    const strong = an.stage === 2
    if (an.v === PROC.FLIP) flip = true
    else if (an.v === PROC.ZOOM) {
      zoom = 1 + ease(an.rel / 6) * (strong ? 0.75 : 0.32)
      rot = ease(an.rel / 6) * (strong ? 0.06 : 0.02)
    } else if (an.v === PROC.OSD) {
      clock = o.clockBack
      if (strong || an.rel > 3.5) { label = o.texts.osdLabel; rec = false }
    }
  }
  g.fillStyle = '#000'
  g.fillRect(0, 0, w, h)
  cover(g, o.img, w, h, zoom, flip, rot)
  if (an && an.pl) drawPlacement(g, w, h, an.pl, an.stage, an.rel, o.sp)
  if (o.local) drawPlacement(g, w, h, o.local, 2, o.localRel, o.sp)
  grain(g, w, h, 0.13 + o.noise * 0.3)
  if (o.flicker) {
    g.fillStyle = `rgba(0,0,0,${o.flicker})`
    g.fillRect(0, 0, w, h)
  }
  scanlines(g, w, h)
  osd(g, w, h, { label, clock, rec, blink: o.blink, footRight: o.foot })

  if (fx && fx.kind === 'seal') {
    const k = fx.t / 1.1
    g.fillStyle = `rgba(255,255,255,${Math.max(0, 0.85 - k * 2.4)})`
    g.fillRect(0, 0, w, h)
    g.save()
    g.translate(w / 2, h / 2)
    g.rotate(-0.09)
    const s = 1 + Math.max(0, 0.6 - k * 3)
    g.scale(s, s)
    g.globalAlpha = Math.min(1, 2.2 - k * 2)
    g.strokeStyle = '#ff3b2f'
    g.fillStyle = '#ff3b2f'
    g.lineWidth = h * 0.012
    g.font = `${h * 0.17}px "Shippori Mincho B1", serif`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    const tw = g.measureText(fx.text).width
    g.strokeRect(-tw / 2 - h * 0.06, -h * 0.14, tw + h * 0.12, h * 0.28)
    g.fillText(fx.text, 0, h * 0.01)
    g.restore()
  } else if (fx && fx.kind === 'false') {
    g.fillStyle = `rgba(255,40,30,${Math.max(0, 0.35 - fx.t * 0.5)})`
    g.fillRect(0, 0, w, h)
  }
  if (o.retune > 0) {
    grain(g, w, h, Math.min(1, o.retune * 1.6))
    g.fillStyle = `rgba(210,225,215,${o.retune * 0.25})`
    for (let i = 0; i < 6; i++) g.fillRect(0, Math.random() * h, w, h * 0.012)
  }
}

/** A still for the break review: the camera angle with the apparition circled. */
export function drawReview(g, w, h, img, pl, sp) {
  g.fillStyle = '#000'
  g.fillRect(0, 0, w, h)
  g.drawImage(img, 0, 0, w, h)
  if (pl) {
    drawPlacement(g, w, h, pl, 2, 6, sp)
    const b = placementBox(pl, w, h)
    g.strokeStyle = '#ff3b2f'
    g.lineWidth = Math.max(2, h * 0.012)
    g.beginPath()
    g.arc(b.x, b.y, Math.max(h * 0.1, b.r), 0, 7)
    g.stroke()
  }
  grain(g, w, h, 0.18)
  scanlines(g, w, h)
}
