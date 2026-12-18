import type { TrackDef } from './Track';

export const TRACK_MARIO: TrackDef = {
  id: 'circuito_mario',
  name: 'Circuito di Mario',
  theme: 'circuit',
  cup: 'Coppa Fungo',
  points: [
    [-96, 0, 48], [-56, 0, 77], [8, 0, 80], [64, 0, 67], [99, 0, 32], [109, 2, -16],
    [83, 3, -54], [35, 3, -48], [13, 2, -6], [-19, 0, 16], [-48, 0, -22], [-29, 2, -64],
    [-72, 2, -74], [-109, 0, -38], [-115, 0, 3],
  ],
  width: 13,
  widths: [{ s: 0.05, extra: 3 }, { s: 0.45, extra: 2 }],
  wallMode: 'walls',
  features: [
    { type: 'wallride', s0: 0.27, s1: 0.43 },
    { type: 'boost', s0: 0.2, s1: 0.225, lat0: -0.4, lat1: 0.4 },
    { type: 'boost', s0: 0.63, s1: 0.655, lat0: -0.4, lat1: 0.4 },
    { type: 'ramp', s0: 0.155, s1: 0.172, lat0: -0.5, lat1: 0.5, height: 1.5 },
    { type: 'pipe', s0: 0.555, s1: 0.568, lat0: 0.45, lat1: 0.85, toS: 0.615, toLat: 0.25 },
  ],
  groundY: -0.4,
  sky: 0x63b8ff,
  fog: 0x9fd4ff,
  fogNear: 110,
  fogFar: 320,
  ambient: 0.85,
  sun: 2.2,
  sunPos: [60, 110, 40],
  itemRows: [0.045, 0.145, 0.3, 0.5, 0.7, 0.86],
  coinRows: [0.1, 0.19, 0.245, 0.36, 0.47, 0.585, 0.69, 0.78, 0.9],
};

export const TRACK_KOOPA: TrackDef = {
  id: 'spiaggia_koopa',
  name: 'Spiaggia Koopa',
  theme: 'beach',
  cup: 'Coppa Fungo',
  points: [
    [-100, 0, 20], [-70, 0, 58], [-15, 1, 70], [40, 1, 62], [85, 0, 35], [100, 0, -5],
    [80, 0, -42], [35, 0, -58], [-10, 0, -40], [-45, 0, -20], [-78, 0, -35], [-108, 0, -15],
  ],
  width: 14,
  widths: [{ s: 0.02, extra: 3 }, { s: 0.6, extra: 2 }],
  wallMode: 'open',
  offroadLimit: 38,
  features: [
    { type: 'underwater', s0: 0.56, s1: 0.71 },
    { type: 'boost', s0: 0.3, s1: 0.328, lat0: -0.35, lat1: 0.35 },
    { type: 'ramp', s0: 0.235, s1: 0.255, lat0: -0.5, lat1: 0.5, height: 1.8 },
    // rampa scorciatoia sul lato esterno: salta oltre la curva con carica o fungo
    { type: 'ramp', s0: 0.865, s1: 0.885, lat0: 0.6, lat1: 1.35, height: 2.1, toS2: 0.97 },
    { type: 'ramp', s0: 0.79, s1: 0.805, lat0: -1.3, lat1: -0.6, height: 2.1, toS2: 0.865 },
  ],
  groundY: -0.5,
  sky: 0x7fd8ff,
  fog: 0xbdeaff,
  fogNear: 120,
  fogFar: 340,
  ambient: 0.95,
  sun: 2.0,
  sunPos: [-50, 120, 30],
  itemRows: [0.04, 0.21, 0.44, 0.67, 0.84, 0.95],
  coinRows: [0.1, 0.17, 0.29, 0.38, 0.49, 0.6, 0.75, 0.82, 0.92],
};

export const TRACK_CASTLE: TrackDef = {
  id: 'castello_bowser',
  name: 'Castello di Bowser',
  theme: 'castle',
  cup: 'Coppa Fungo',
  points: [
    [-90, 0, 55], [-90, 2, 0], [-88, 0, -55], [-35, 4, -60], [0, 6, -20], [35, 6, -60],
    [92, 2, -58], [95, 0, -5], [60, 0, 10], [62, 0, 52], [10, 2, 60], [-20, 0, 30], [-45, 0, 58],
  ],
  width: 12.5,
  widths: [{ s: 0.05, extra: 2.5 }],
  wallMode: 'walls',
  features: [
    { type: 'gap', s0: 0.385, s1: 0.397 },
    { type: 'boost', s0: 0.475, s1: 0.5, lat0: -0.35, lat1: 0.35 },
    { type: 'glide', s0: 0.715, s1: 0.74, lat0: -0.7, lat1: 0.7 },
    { type: 'gap', s0: 0.74, s1: 0.815 },
    { type: 'boost', s0: 0.2, s1: 0.225, lat0: -0.35, lat1: 0.35 },
    { type: 'ramp', s0: 0.6, s1: 0.615, lat0: -0.5, lat1: 0.5, height: 1.4 },
  ],
  // piattaforma larga quanto la pista: copre sempre la zona guidabile, niente cadute a caso
  platforms: [{ s: 0.391, latAmp: 1.4, halfLen: 5.2, halfWid: 7.2, speed: 1.1, phase: 0 }],
  groundY: -1.4,
  sky: 0x1c1020,
  fog: 0x3a1414,
  fogNear: 90,
  fogFar: 270,
  ambient: 0.55,
  sun: 1.4,
  sunPos: [40, 90, -30],
  itemRows: [0.04, 0.16, 0.53, 0.66, 0.9],
  coinRows: [0.1, 0.2, 0.27, 0.33, 0.55, 0.63, 0.88, 0.93],
};

export const TRACK_RAINBOW: TrackDef = {
  id: 'pista_arcobaleno',
  name: 'Pista Arcobaleno',
  theme: 'rainbow',
  cup: 'Coppa Fungo',
  points: [
    [-90, 2, 10], [-70, 4, 50], [-25, 6, 65], [25, 9, 62], [72, 10, 45], [95, 10, 8],
    [88, 12, -38], [55, 14, -62], [12, 14, -50], [-10, 12, -18], [-40, 10, -25],
    [-70, 8, -52], [-100, 6, -30],
  ],
  width: 13,
  widths: [{ s: 0.02, extra: 2.5 }, { s: 0.45, extra: 2 }, { s: 0.8, extra: 2 }],
  wallMode: 'none',
  features: [
    { type: 'glide', s0: 0.235, s1: 0.255, lat0: -0.7, lat1: 0.7 },
    { type: 'gap', s0: 0.255, s1: 0.35 },
    // (rimosso il vecchio 'loop': torsione della pista a 360 gradi che faceva finire camera e kart dentro il nastro)
    { type: 'ramp', s0: 0.585, s1: 0.605, lat0: -0.6, lat1: 0.6, height: 2.1 },
    { type: 'gap', s0: 0.605, s1: 0.635 },
    { type: 'boost', s0: 0.14, s1: 0.165, lat0: -0.35, lat1: 0.35 },
    { type: 'ramp', s0: 0.7, s1: 0.715, lat0: -0.5, lat1: 0.5, height: 1.5 },
    { type: 'boost', s0: 0.9, s1: 0.925, lat0: -0.35, lat1: 0.35 },
  ],
  groundY: -60,
  sky: 0x050514,
  fog: 0x080818,
  fogNear: 160,
  fogFar: 420,
  ambient: 0.9,
  sun: 1.6,
  sunPos: [0, 80, 0],
  itemRows: [0.04, 0.19, 0.4, 0.56, 0.76, 0.87],
  coinRows: [0.08, 0.12, 0.18, 0.22, 0.38, 0.42, 0.55, 0.66, 0.74, 0.8, 0.95],
};

export const TRACK_FREEROAM: TrackDef = {
  id: 'isola_free_roam',
  name: 'Isola del Regno',
  theme: 'freeroam',
  cup: '',
  points: [
    [-70, 0, 30], [-45, 0.5, 62], [0, 1, 72], [48, 0.5, 62], [82, 0, 35], [88, 0, -11],
    [62, 1, -46], [18, 1.5, -54], [-18, 1, -74], [-55, 0.5, -64], [-86, 0, -28], [-90, 0, 6],
  ],
  width: 12,
  widths: [{ s: 0.02, extra: 3 }],
  wallMode: 'open',
  offroadLimit: 46,
  features: [
    { type: 'boost', s0: 0.12, s1: 0.15, lat0: -0.35, lat1: 0.35 },
    { type: 'ramp', s0: 0.3, s1: 0.32, lat0: -0.5, lat1: 0.5, height: 1.9 },
    { type: 'ramp', s0: 0.55, s1: 0.575, lat0: 1.4, lat1: 2.6, height: 2.2 },
    { type: 'boost', s0: 0.72, s1: 0.75, lat0: -0.35, lat1: 0.35 },
    { type: 'ramp', s0: 0.85, s1: 0.87, lat0: -2.4, lat1: -1.3, height: 2.0 },
  ],
  groundY: -0.4,
  sky: 0x63b8ff,
  fog: 0xa8dcff,
  fogNear: 130,
  fogFar: 360,
  ambient: 0.9,
  sun: 2.1,
  sunPos: [50, 110, 30],
  itemRows: [],
  coinRows: [0.06, 0.2, 0.42, 0.5, 0.66, 0.8, 0.94],
  freeRoamCoins: true,
};

export const TRACK_ARENA: TrackDef = {
  id: 'arena_battaglia',
  name: 'Arena dei Palloncini',
  theme: 'arena',
  cup: '',
  points: (() => {
    const pts: [number, number, number][] = [];
    const R = 32;
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      pts.push([Math.cos(a) * R, 0, Math.sin(a) * R]);
    }
    return pts;
  })(),
  width: 63,
  wallMode: 'walls',
  features: [
    { type: 'boost', s0: 0.05, s1: 0.09, lat0: -0.12, lat1: 0.12 },
    { type: 'boost', s0: 0.55, s1: 0.59, lat0: -0.12, lat1: 0.12 },
  ],
  groundY: -0.4,
  sky: 0x4aa8ff,
  fog: 0xa8dcff,
  fogNear: 120,
  fogFar: 320,
  ambient: 0.95,
  sun: 2.1,
  sunPos: [40, 100, 30],
  itemRows: [0.1, 0.2, 0.3, 0.4, 0.6, 0.7, 0.8, 0.9],
  coinRows: [],
};

// Percorsi inediti costruiti con i temi e gli elementi grafici già presenti,
// ispirati alle ambientazioni classiche della serie.
const TRACK_TOAD: TrackDef = {
  ...TRACK_MARIO, id:'circuito_toad', name:'Circuito di Toad', cup:'Coppa Fiore',
  points:[[-100,0,20],[-78,0,65],[-25,1,77],[36,1,66],[91,0,42],[110,0,-8],[82,2,-54],[32,2,-75],[-28,0,-63],[-76,0,-40]],
  features:[{type:'boost',s0:.24,s1:.265,lat0:-.4,lat1:.4},{type:'ramp',s0:.69,s1:.71,lat0:-.5,lat1:.5,height:1.6}],
};
const TRACK_MUSHROOM: TrackDef = {
  ...TRACK_KOOPA, id:'gola_fungo', name:'Gola Fungo', cup:'Coppa Fiore', theme:'beach',
  points:[[-105,0,15],[-76,3,61],[-35,7,82],[18,8,73],[67,5,50],[100,1,12],[75,0,-28],[34,2,-55],[-10,4,-42],[-48,2,-18],[-83,0,-25]],
  features:[{type:'ramp',s0:.2,s1:.22,lat0:-.6,lat1:.6,height:2},{type:'gap',s0:.46,s1:.48},{type:'glide',s0:.43,s1:.455,lat0:-.7,lat1:.7},{type:'boost',s0:.72,s1:.75,lat0:-.4,lat1:.4}],
};
const TRACK_MINE: TrackDef = {
  ...TRACK_CASTLE, id:'miniera_wario', name:'Miniera di Wario', cup:'Coppa Stella',
  points:[[-110,0,45],[-94,4,-4],[-57,9,-58],[-9,12,-78],[40,9,-61],[82,5,-25],[106,1,21],[70,0,61],[18,4,73],[-29,7,53],[-73,3,18]],
  features:[{type:'boost',s0:.19,s1:.215,lat0:-.4,lat1:.4},{type:'ramp',s0:.48,s1:.5,lat0:-.5,lat1:.5,height:1.8},{type:'gap',s0:.72,s1:.745},{type:'glide',s0:.69,s1:.715,lat0:-.7,lat1:.7}],
};
const TRACK_GHOST: TrackDef = {
  ...TRACK_RAINBOW, id:'valle_ghost', name:'Valle Fantasma', cup:'Coppa Stella', theme:'castle',
  points:[[-105,0,30],[-72,2,68],[-22,4,73],[30,2,53],[82,0,61],[105,0,16],[75,2,-27],[31,5,-63],[-17,4,-56],[-49,1,-22],[-86,0,-20]],
  features:[{type:'gap',s0:.33,s1:.35},{type:'ramp',s0:.305,s1:.325,lat0:-.6,lat1:.6,height:1.8},{type:'boost',s0:.58,s1:.61,lat0:-.4,lat1:.4}],
};

export const ALL_TRACKS: TrackDef[] = [TRACK_MARIO, TRACK_KOOPA, TRACK_CASTLE, TRACK_RAINBOW, TRACK_TOAD, TRACK_MUSHROOM, TRACK_MINE, TRACK_GHOST];

export interface CupDef {
  id: string;
  name: string;
  color: string;
  tracks: string[];
}

export const CUPS: CupDef[] = [
  { id: 'fungo', name: 'Coppa Fungo', color: '#e52521', tracks: ['circuito_mario', 'spiaggia_koopa', 'castello_bowser', 'pista_arcobaleno'] },
  { id: 'fiore', name: 'Coppa Fiore', color: '#ff7fbf', tracks: ['circuito_toad', 'gola_fungo', 'circuito_mario', 'spiaggia_koopa'] },
  { id: 'stella', name: 'Coppa Stella', color: '#ffd93b', tracks: ['miniera_wario', 'valle_ghost', 'castello_bowser', 'pista_arcobaleno'] },
];

export function getTrackDef(id: string): TrackDef {
  if (id === TRACK_ARENA.id) return TRACK_ARENA;
  if (id === TRACK_FREEROAM.id) return TRACK_FREEROAM;
  return ALL_TRACKS.find((t) => t.id === id) ?? TRACK_MARIO;
}
