// Shared constants and the anomaly catalogue. server.js keeps its own copy of the
// timeline and of COUNTS (it cannot import this file); test/sim.mjs checks they match.

export const TL = {
  S1: 45, B1: 210, S2: 225, B2: 390, S3: 405, END: 570, DONE: 600,
  FIN: 420, FIN_LEN: 80, ISO_LEN: 72,
  ANG: 7, SHOW2: 21, LIFE: 28, GRACE: 2.5,
}
export const CAM_OFF = [0, 2, 4, 5]
export const ANGLES = 'abc'

export function angleAt(cam, tSec) {
  return ((Math.floor((tSec + CAM_OFF[cam]) / TL.ANG) % 3) + 3) % 3
}

/** Which part of the night a time (seconds from t0) is in. */
export function phaseAt(t) {
  if (t < TL.S1) return { id: 'brief', n: 0, end: TL.S1 }
  if (t < TL.B1) return { id: 'ses', n: 1, end: TL.B1 }
  if (t < TL.S2) return { id: 'brk', n: 1, end: TL.S2 }
  if (t < TL.B2) return { id: 'ses', n: 2, end: TL.B2 }
  if (t < TL.S3) return { id: 'brk', n: 2, end: TL.S3 }
  if (t < TL.END) return { id: 'ses', n: 3, end: TL.END }
  return { id: 'end', n: 3, end: TL.DONE }
}

// k: stand | shadow | face | crawl | hand | hang
// stand/shadow/crawl: x = centre, y = feet (bottom). face: x,y = centre. hand: x,y = where it comes out,
// f = 1 reaches left. hang: x = centre, y = top. h = height as a fraction of the frame height.
export const CAT = [
  [ // CAM-01 entrance / hallway
    [
      { k: 'stand', x: 0.76, y: 0.68, h: 0.55 },
      { k: 'stand', x: 0.43, y: 0.33, h: 0.22 },
      { k: 'crawl', x: 0.42, y: 0.74, h: 0.24 },
      { k: 'hand', x: 0.69, y: 0.42, h: 0.2, f: 1 },
    ],
    [
      { k: 'stand', x: 0.365, y: 0.72, h: 0.62 },
      { k: 'face', x: 0.548, y: 0.07, h: 0.12 },
      { k: 'crawl', x: 0.52, y: 0.88, h: 0.28 },
    ],
    [
      { k: 'stand', x: 0.8, y: 0.85, h: 0.74 },
      { k: 'stand', x: 0.45, y: 0.52, h: 0.3 },
      { k: 'hang', x: 0.47, y: 0.0, h: 0.36 },
      { k: 'hand', x: 0.73, y: 0.5, h: 0.22, f: 1 },
    ],
  ],
  [ // CAM-02 tatami room
    [
      { k: 'stand', x: 0.87, y: 0.62, h: 0.5 },
      { k: 'face', x: 0.57, y: 0.2, h: 0.15 },
      { k: 'crawl', x: 0.45, y: 0.88, h: 0.27 },
      { k: 'shadow', x: 0.2, y: 0.5, h: 0.4 },
    ],
    [
      { k: 'stand', x: 0.335, y: 0.5, h: 0.42 },
      { k: 'stand', x: 0.61, y: 0.5, h: 0.42 },
      { k: 'crawl', x: 0.24, y: 0.78, h: 0.22 },
      { k: 'hang', x: 0.75, y: 0.0, h: 0.42 },
    ],
    [
      { k: 'face', x: 0.695, y: 0.25, h: 0.17 },
      { k: 'shadow', x: 0.2, y: 0.52, h: 0.45 },
      { k: 'hand', x: 0.13, y: 0.7, h: 0.16 },
      { k: 'stand', x: 0.695, y: 0.6, h: 0.5 },
    ],
  ],
  [ // CAM-03 kitchen
    [
      { k: 'stand', x: 0.59, y: 0.44, h: 0.38 },
      { k: 'face', x: 0.08, y: 0.17, h: 0.14 },
      { k: 'crawl', x: 0.3, y: 0.97, h: 0.26 },
    ],
    [
      { k: 'stand', x: 0.17, y: 0.72, h: 0.6 },
      { k: 'face', x: 0.82, y: 0.16, h: 0.13 },
      { k: 'hang', x: 0.45, y: 0.0, h: 0.4 },
    ],
    [
      { k: 'stand', x: 0.405, y: 0.6, h: 0.55 },
      { k: 'stand', x: 0.87, y: 0.75, h: 0.6 },
      { k: 'hand', x: 0.44, y: 0.82, h: 0.18 },
    ],
  ],
  [ // CAM-04 washroom / bath
    [
      { k: 'stand', x: 0.8, y: 0.72, h: 0.6 },
      { k: 'face', x: 0.15, y: 0.15, h: 0.15 },
      { k: 'crawl', x: 0.45, y: 0.92, h: 0.26 },
    ],
    [
      { k: 'stand', x: 0.12, y: 0.9, h: 0.8 },
      { k: 'face', x: 0.46, y: 0.08, h: 0.12 },
      { k: 'hand', x: 0.92, y: 0.5, h: 0.22, f: 1 },
    ],
    [
      { k: 'face', x: 0.73, y: 0.6, h: 0.17 },
      { k: 'face', x: 0.78, y: 0.1, h: 0.13 },
      { k: 'shadow', x: 0.38, y: 0.86, h: 0.7 },
      { k: 'hand', x: 0.64, y: 0.55, h: 0.17, f: 1 },
    ],
  ],
]

export const COUNTS = CAT.map((cam) => cam.map((ang) => ang.length))
// Anomalies drawn in code instead of a sprite: v = -1 flip, -2 osd, -3 zoom
export const PROC = { FLIP: -1, OSD: -2, ZOOM: -3 }

export const VOICE_LINES = ['greet', 'seal', 'praise', 'miss', 'blame', 'idle', 'weird', 'mad1', 'mad2']
