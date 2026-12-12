// Settings shared by the TV page and the phone remote.
export const SCENES = [
  { id: 'noir', name: 'Gallery Noir', layout: 'hero', color: 'propane', room: 'hall' },
  { id: 'water', name: 'Still Water', layout: 'hero', color: 'natgas', room: 'chapel' },
  { id: 'lab', name: 'Victorian Laboratory', layout: 'panorama', color: 'propane', room: 'wood' },
  { id: 'conservatory', name: 'Night Conservatory', layout: 'organ', color: 'copper', room: 'chapel' },
  { id: 'stage', name: 'Concert Stage', layout: 'stereo', color: 'propane', room: 'hall' },
  { id: 'museum', name: 'Marble Museum', layout: 'macro', color: 'natgas', room: 'chapel' }
];
export const LAYOUTS = [
  { id: 'hero', name: 'Hero' }, { id: 'panorama', name: 'Panorama' }, { id: 'macro', name: 'Macro' },
  { id: 'stereo', name: 'Stereo pair' }, { id: 'organ', name: 'Organ' }, { id: 'table', name: 'Flame table' }
];
export const COLORS = [
  { id: 'propane', name: 'Propane', group: 'Natural' }, { id: 'natgas', name: 'Natural gas', group: 'Natural' },
  { id: 'copper', name: 'Copper', group: 'Mineral' }, { id: 'strontium', name: 'Strontium', group: 'Mineral' },
  { id: 'potassium', name: 'Potassium', group: 'Mineral' }, { id: 'boron', name: 'Boron', group: 'Mineral' },
  { id: 'spectral', name: 'Spectral', group: 'Artistic' }
];
export const SOURCES = [
  { id: 'files', name: 'Music files' }, { id: 'mic', name: 'Room microphone' }, { id: 'tab', name: 'Tab or system audio' },
  { id: 'tone', name: 'Tone generator' }, { id: 'none', name: 'Theremin only' }
];
export const TONES = [{ id: 'tone', name: 'Pure tone' }, { id: 'sweep', name: 'Slow sweep' }, { id: 'chord', name: 'Chord' }];
export const VOICES = [
  { id: 'classic', name: 'Classic theremin' }, { id: 'sine', name: 'Pure sine' }, { id: 'glass', name: 'Glass harmonica' },
  { id: 'cello', name: 'Bowed cello' }, { id: 'choir', name: 'Choir pad' }
];
export const SNAPS = [
  { id: 'off', name: 'Off' }, { id: 'chromatic', name: 'Chromatic' }, { id: 'major', name: 'Major' },
  { id: 'pentatonic', name: 'Minor pentatonic' }, { id: 'songkey', name: 'Song key' },
  { id: 'tube', name: 'Tube resonances (biggest flames)' }
];
export const ROOMS = [{ id: 'auto', name: 'Match the scene' }, { id: 'hall', name: 'Concert hall' }, { id: 'chapel', name: 'Stone chapel' }, { id: 'wood', name: 'Wooden room' }];
export const TIERS = [{ id: 'auto', name: 'Automatic' }, { id: 'cinema', name: 'Cinema' }, { id: 'high', name: 'High' }, { id: 'standard', name: 'Standard' }, { id: 'tv', name: 'TV browser' }];
export const TIER_ORDER = ['cinema', 'high', 'standard', 'tv'];

export const DEFAULTS = {
  scene: 'noir', layout: 'hero', color: 'propane',
  source: 'tone', playing: false, volume: 0.8, shuffle: false,
  toneMode: 'tone', toneFreq: 107.5,
  theremin: false, handPreview: false, voice: 'classic', rangeLow: 48, rangeOctaves: 3, snap: 'tube', room: 'auto', lefty: false, camera: 'webcam',
  physics: 'pure', tubeLength: 2.4, gas: 1.0,
  tier: 'auto', galleryMinutes: 0, idleDim: true, cameraMotion: true
};
const KEY = 'rubens-state';
// Bumped when a default changes in a way saved settings should pick up once.
const STATE_VERSION = 2;
export function loadState() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) {}
  // version 2: 'Tube resonances' became the theremin's default snap. A saved 'Off' was almost
  // always just the old default, so it moves over once; any other choice is kept.
  if ((saved.stateVersion || 1) < 2 && saved.snap === 'off') saved.snap = 'tube';
  return Object.assign({}, DEFAULTS, saved, { stateVersion: STATE_VERSION });
}
export function saveState(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} }
export const cycle = (list, id, dir = 1) => list[(list.findIndex(x => x.id === id) + dir + list.length) % list.length].id;
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
