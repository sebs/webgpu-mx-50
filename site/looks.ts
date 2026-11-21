// Named looks for the live benches: each is a list of store commands applied to the
// factory preset. scripts/site-data.ts runs every list through the headless engine and
// writes the result as a real ADR-0015 field-preset file (site/generated/presets/), so a
// bench boots through the same sanitising import path as a user's own preset file — and
// a look whose commands stop making sense fails the build instead of shipping.
//
// DOM-free on purpose: the generator and the unit suite import it.

import type { Command } from '../src/state/commands.js';

export interface Look {
  readonly id: string;
  readonly title: string;
  readonly commands: readonly Command[];
}

const A_ON_AIR: readonly Command[] = [
  { type: 'SET_PROGRAM_OUT', mode: 'effect' },
  { type: 'SET_TRANSITION_TYPE', transition: 'mix' },
  { type: 'SET_LEVER', position: 0 },
];

export const LOOKS: readonly Look[] = [
  {
    id: 'plain',
    title: 'Factory panel on the pattern feeds',
    commands: [...A_ON_AIR],
  },
  {
    id: 'cc-tint',
    title: 'Colour correction: low chroma with a joystick tint',
    commands: [
      ...A_ON_AIR,
      { type: 'PRESS_COLOUR_CORRECT', bus: 'A' },
      { type: 'PRESS_COLOUR_CORRECT', bus: 'A' },
      { type: 'SET_CHROMA', bus: 'A', value: 0.3 },
      { type: 'SET_CC_JOYSTICK', bus: 'A', x: 0.55, y: -0.35 },
    ],
  },
  {
    id: 'effect-mosaic',
    title: 'Digital effect: Mosaic on bus A',
    commands: [
      ...A_ON_AIR,
      { type: 'ASSIGN_SOURCE', bus: 'A', source: 2 },
      { type: 'SELECT_EFFECT_BUS', bus: 'A' },
      { type: 'CHOOSE_EFFECT', effect: 'mosaic' },
      { type: 'SET_MOSAIC_SIZE', step: 10 },
      { type: 'PRESS_EFFECT_ON' },
    ],
  },
  {
    id: 'freeze-trail',
    title: 'Freeze family: Trail on the bouncing ball',
    commands: [
      ...A_ON_AIR,
      { type: 'ASSIGN_SOURCE', bus: 'A', source: 1 },
      { type: 'SELECT_EFFECT_BUS', bus: 'A' },
      { type: 'ENGAGE_FREEZE', effect: 'trail', on: true },
    ],
  },
  {
    id: 'positioner-pip',
    title: 'Positioner: a compressed Square-wipe inset',
    commands: [
      { type: 'SET_PROGRAM_OUT', mode: 'effect' },
      { type: 'ASSIGN_SOURCE', bus: 'A', source: 2 },
      { type: 'ASSIGN_SOURCE', bus: 'B', source: 4 },
      { type: 'SET_TRANSITION_TYPE', transition: 'wipe' },
      { type: 'PRESS_WIPE_FAMILY', family: 'square' },
      { type: 'PRESS_COMPRESSION' },
      { type: 'PRESS_BORDER' },
      { type: 'SET_LEVER', position: 0.4 },
      { type: 'PRESS_POSITIONER' },
      { type: 'SET_POSITIONER_JOYSTICK', x: 0.45, y: -0.35 },
    ],
  },
  {
    id: 'mix-half',
    title: 'Mix / Wipe: lever at centre, Mix',
    commands: [
      { type: 'SET_PROGRAM_OUT', mode: 'effect' },
      { type: 'ASSIGN_SOURCE', bus: 'B', source: 3 },
      { type: 'SET_TRANSITION_TYPE', transition: 'mix' },
      { type: 'SET_LEVER', position: 0.5 },
    ],
  },
  {
    id: 'wipe-border',
    title: 'Mix / Wipe: a bordered diagonal wipe, mid-throw',
    commands: [
      { type: 'SET_PROGRAM_OUT', mode: 'effect' },
      { type: 'ASSIGN_SOURCE', bus: 'B', source: 4 },
      { type: 'SET_TRANSITION_TYPE', transition: 'wipe' },
      { type: 'PRESS_WIPE_FAMILY', family: 'diagonal' },
      { type: 'PRESS_BORDER' },
      { type: 'SET_LEVER', position: 0.45 },
    ],
  },
  {
    id: 'dsk-title',
    title: 'Downstream key: bus B highlights keyed over bus A, drop shadow',
    commands: [
      ...A_ON_AIR,
      { type: 'ASSIGN_SOURCE', bus: 'A', source: 2 },
      { type: 'ASSIGN_SOURCE', bus: 'B', source: 1 },
      { type: 'SET_DSK_KEY_SOURCE', source: 'B' },
      { type: 'SET_DSK_FILL', fill: 'white' },
      { type: 'SET_DSK_LOW', level: 0.85 },
      { type: 'SET_DSK_HIGH', level: 1 },
      { type: 'SET_DSK_EDGE', edge: 'drop-shadow' },
      { type: 'SET_DSK_ON', on: true },
    ],
  },
  {
    // Meant for a bench whose Source 1 is a title card clip (black type on white,
    // site/assets/title-lower-third.mp4): bus A carries the card off air, bus B is on air,
    // and the DSK keys the card's dark letters from bus A — the default 0…0.42 window.
    id: 'dsk-lower-third',
    title: 'Downstream key: a lower third from a title card on bus A, over bus B',
    commands: [
      { type: 'SET_PROGRAM_OUT', mode: 'effect' },
      { type: 'SET_TRANSITION_TYPE', transition: 'mix' },
      { type: 'ASSIGN_SOURCE', bus: 'A', source: 1 },
      { type: 'ASSIGN_SOURCE', bus: 'B', source: 2 },
      { type: 'SET_LEVER', position: 1 },
      { type: 'SET_DSK_KEY_SOURCE', source: 'A' },
      { type: 'SET_DSK_FILL', fill: 'white' },
      { type: 'SET_DSK_LOW', level: 0 },
      { type: 'SET_DSK_HIGH', level: 0.42 },
      { type: 'SET_DSK_EDGE', edge: 'narrow-border' },
      { type: 'SET_DSK_EDGE_COLOR', colorIndex: 8 },
      { type: 'SET_DSK_ON', on: true },
    ],
  },
  {
    // The same wiring with a big solid word (site/assets/title-stencil.mp4) and REVERSE:
    // everything outside the letters is keyed, so the white fill covers the frame and
    // bus B shows only through the type.
    id: 'dsk-stencil',
    title: 'Downstream key: REVERSE turns a title card into a stencil over bus B',
    commands: [
      { type: 'SET_PROGRAM_OUT', mode: 'effect' },
      { type: 'SET_TRANSITION_TYPE', transition: 'mix' },
      { type: 'ASSIGN_SOURCE', bus: 'A', source: 1 },
      { type: 'ASSIGN_SOURCE', bus: 'B', source: 2 },
      { type: 'SET_LEVER', position: 1 },
      { type: 'SET_DSK_KEY_SOURCE', source: 'A' },
      { type: 'SET_DSK_FILL', fill: 'white' },
      { type: 'SET_DSK_LOW', level: 0 },
      { type: 'SET_DSK_HIGH', level: 0.42 },
      { type: 'SET_DSK_EDGE', edge: 'normal' },
      { type: 'PRESS_DSK_REVERSE' },
      { type: 'SET_DSK_ON', on: true },
    ],
  },
  {
    // A scrolling credits card (site/assets/title-credits.mp4) keyed live, frame by frame:
    // MATTE fill in yellow, so the edge is forced black — a drop shadow over the rings.
    id: 'dsk-credits',
    title: 'Downstream key: a credit roll in a yellow matte fill with a drop shadow',
    commands: [
      { type: 'SET_PROGRAM_OUT', mode: 'effect' },
      { type: 'SET_TRANSITION_TYPE', transition: 'mix' },
      { type: 'ASSIGN_SOURCE', bus: 'A', source: 1 },
      { type: 'ASSIGN_SOURCE', bus: 'B', source: 3 },
      { type: 'SET_LEVER', position: 1 },
      { type: 'SET_MATTE_COLOR', colorIndex: 2 },
      { type: 'SET_DSK_KEY_SOURCE', source: 'A' },
      { type: 'SET_DSK_FILL', fill: 'matte' },
      { type: 'SET_DSK_LOW', level: 0 },
      { type: 'SET_DSK_HIGH', level: 0.42 },
      { type: 'SET_DSK_EDGE', edge: 'drop-shadow' },
      { type: 'SET_DSK_ON', on: true },
    ],
  },
  {
    // Trail on the scrolling credits card: a cascade of shrinking copies on a ground that
    // decays to black. REVERSE keys the light cards, so each copy becomes a white card with
    // the credits cut through it; older copies darken out of the window and drop away.
    id: 'dsk-credits-trail',
    title: 'Downstream key: Trail on the credit roll, keyed with REVERSE',
    commands: [
      { type: 'SET_PROGRAM_OUT', mode: 'effect' },
      { type: 'SET_TRANSITION_TYPE', transition: 'mix' },
      { type: 'ASSIGN_SOURCE', bus: 'A', source: 1 },
      { type: 'ASSIGN_SOURCE', bus: 'B', source: 4 },
      { type: 'SET_LEVER', position: 1 },
      { type: 'SELECT_EFFECT_BUS', bus: 'A' },
      { type: 'ENGAGE_FREEZE', effect: 'trail', on: true },
      { type: 'SET_DSK_KEY_SOURCE', source: 'A' },
      { type: 'SET_DSK_FILL', fill: 'white' },
      { type: 'SET_DSK_LOW', level: 0 },
      { type: 'SET_DSK_HIGH', level: 0.42 },
      { type: 'SET_DSK_EDGE', edge: 'normal' },
      { type: 'PRESS_DSK_REVERSE' },
      { type: 'SET_DSK_ON', on: true },
    ],
  },
  {
    // The stencil's twin: no REVERSE, but Nega on bus A inverts the card before the key
    // sees it — the same picture by a different route, because the key only sees brightness.
    id: 'dsk-stencil-nega',
    title: 'Downstream key: Nega on the title card instead of REVERSE',
    commands: [
      { type: 'SET_PROGRAM_OUT', mode: 'effect' },
      { type: 'SET_TRANSITION_TYPE', transition: 'mix' },
      { type: 'ASSIGN_SOURCE', bus: 'A', source: 1 },
      { type: 'ASSIGN_SOURCE', bus: 'B', source: 2 },
      { type: 'SET_LEVER', position: 1 },
      { type: 'SELECT_EFFECT_BUS', bus: 'A' },
      { type: 'CHOOSE_EFFECT', effect: 'nega' },
      { type: 'PRESS_EFFECT_ON' },
      { type: 'SET_DSK_KEY_SOURCE', source: 'A' },
      { type: 'SET_DSK_FILL', fill: 'white' },
      { type: 'SET_DSK_LOW', level: 0 },
      { type: 'SET_DSK_HIGH', level: 0.42 },
      { type: 'SET_DSK_EDGE', edge: 'normal' },
      { type: 'SET_DSK_ON', on: true },
    ],
  },
  {
    // The big stencil word, not reversed: white letters with a wide red border, and the
    // matte GRADATION grading that border down the frame — dim at the top, full at the bottom.
    id: 'dsk-graded-edge',
    title: 'Downstream key: a wide red border graded by GRADATION',
    commands: [
      { type: 'SET_PROGRAM_OUT', mode: 'effect' },
      { type: 'SET_TRANSITION_TYPE', transition: 'mix' },
      { type: 'ASSIGN_SOURCE', bus: 'A', source: 1 },
      { type: 'ASSIGN_SOURCE', bus: 'B', source: 3 },
      { type: 'SET_LEVER', position: 1 },
      { type: 'SET_GRADATION', on: true },
      { type: 'SET_DSK_KEY_SOURCE', source: 'A' },
      { type: 'SET_DSK_FILL', fill: 'white' },
      { type: 'SET_DSK_LOW', level: 0 },
      { type: 'SET_DSK_HIGH', level: 0.42 },
      { type: 'SET_DSK_EDGE', edge: 'wide-border' },
      { type: 'SET_DSK_EDGE_COLOR', colorIndex: 6 },
      { type: 'SET_DSK_ON', on: true },
    ],
  },
  {
    // A card of five greys at linear luma 0, .13, .28, .46, .66 (site/assets/title-window.mp4),
    // each labelled with its own value. High at 0.35 keys the first three; move Low and High
    // and the window picks which swatches become title.
    id: 'dsk-window',
    title: 'Downstream key: the luminance window over a card of five greys',
    commands: [
      { type: 'SET_PROGRAM_OUT', mode: 'effect' },
      { type: 'SET_TRANSITION_TYPE', transition: 'mix' },
      { type: 'ASSIGN_SOURCE', bus: 'A', source: 1 },
      { type: 'ASSIGN_SOURCE', bus: 'B', source: 2 },
      { type: 'SET_LEVER', position: 1 },
      { type: 'SET_DSK_KEY_SOURCE', source: 'A' },
      { type: 'SET_DSK_FILL', fill: 'white' },
      { type: 'SET_DSK_LOW', level: 0 },
      { type: 'SET_DSK_HIGH', level: 0.35 },
      { type: 'SET_DSK_EDGE', edge: 'narrow-border' },
      { type: 'SET_DSK_EDGE_COLOR', colorIndex: 8 },
      { type: 'SET_DSK_ON', on: true },
    ],
  },
  {
    // The lower-third card again, then Fade with only VIDEO enabled: the picture goes
    // most of the way to black and the title, downstream of it, stays at full strength.
    id: 'dsk-title-stays',
    title: 'Fade: the picture fades toward black, the lower third stays',
    commands: [
      { type: 'SET_PROGRAM_OUT', mode: 'effect' },
      { type: 'SET_TRANSITION_TYPE', transition: 'mix' },
      { type: 'ASSIGN_SOURCE', bus: 'A', source: 1 },
      { type: 'ASSIGN_SOURCE', bus: 'B', source: 2 },
      { type: 'SET_LEVER', position: 1 },
      { type: 'SET_DSK_KEY_SOURCE', source: 'A' },
      { type: 'SET_DSK_FILL', fill: 'white' },
      { type: 'SET_DSK_LOW', level: 0 },
      { type: 'SET_DSK_HIGH', level: 0.42 },
      { type: 'SET_DSK_EDGE', edge: 'narrow-border' },
      { type: 'SET_DSK_EDGE_COLOR', colorIndex: 8 },
      { type: 'SET_DSK_ON', on: true },
      { type: 'SET_FADE_TARGET', target: 'black' },
      { type: 'SET_FADE_ENABLE', element: 'video', on: true },
      { type: 'SET_FADE_ENABLE', element: 'dsk', on: false },
      { type: 'SET_FADE_ENABLE', element: 'audio', on: false },
      { type: 'SET_FADE_LEVER', position: 0.75 },
    ],
  },
  {
    id: 'fade-video-only',
    title: 'Fade: VIDEO only toward black — the title stays',
    commands: [
      ...A_ON_AIR,
      { type: 'ASSIGN_SOURCE', bus: 'A', source: 2 },
      { type: 'ASSIGN_SOURCE', bus: 'B', source: 1 },
      { type: 'SET_DSK_KEY_SOURCE', source: 'B' },
      { type: 'SET_DSK_LOW', level: 0.85 },
      { type: 'SET_DSK_HIGH', level: 1 },
      { type: 'SET_DSK_EDGE', edge: 'drop-shadow' },
      { type: 'SET_DSK_ON', on: true },
      { type: 'SET_FADE_TARGET', target: 'black' },
      { type: 'SET_FADE_ENABLE', element: 'video', on: true },
      { type: 'SET_FADE_ENABLE', element: 'dsk', on: false },
      { type: 'SET_FADE_ENABLE', element: 'audio', on: false },
      { type: 'SET_FADE_LEVER', position: 0.7 },
    ],
  },
  {
    id: 'program-clean',
    title: 'Program Out: an effected composite, one button from a clean bus',
    commands: [
      { type: 'SET_PROGRAM_OUT', mode: 'effect' },
      { type: 'ASSIGN_SOURCE', bus: 'A', source: 1 },
      { type: 'ASSIGN_SOURCE', bus: 'B', source: 3 },
      { type: 'SELECT_EFFECT_BUS', bus: 'A' },
      { type: 'CHOOSE_EFFECT', effect: 'nega' },
      { type: 'PRESS_EFFECT_ON' },
      { type: 'SET_TRANSITION_TYPE', transition: 'mix' },
      { type: 'SET_LEVER', position: 0.35 },
    ],
  },
];

/** The look with `id`; throws on an unknown id so a typo fails loudly at build time. */
export function look(id: string): Look {
  for (let i = 0; i < LOOKS.length; i++) if (LOOKS[i]!.id === id) return LOOKS[i]!;
  throw new Error(`unknown look: ${id}`);
}
