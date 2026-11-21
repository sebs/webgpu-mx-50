// Route: /machine/text/
//
// Text on a mixer with no character generator. Every bench keys a short title-card clip
// (site/assets/title-*.mp4, black type on white) from bus A, off air, over a pattern feed
// on bus B — the DSK doing what it did in 1994 with a caption camera. No new features:
// each look is plain store commands (site/looks.ts).

import { mountShell, section, body, el, href, blockCard } from '../shell.js';
import { liveBench } from '../demos/live.js';

const main = mountShell({ route: 'machine/text/' });

const intro = el('section');
intro.style.padding = '64px 0 8px';
const introWrap = el('div', { class: 'mx-wrap' });
introWrap.innerHTML = `
  <span class="mx-label">The Machine · deep dive</span>
  <h1 style="margin:14px 0 18px;max-width:20ch">Text on the mixer</h1>
  <p class="mx-prose" style="font-size:17px;color:var(--mx-label);max-width:62ch">
    The mixer has no character generator, and neither had the hardware. Titles came in on a
    video input, from a caption camera or a separate generator, as black type on a white card,
    and the <a href="${href('machine/')}#downstream-key">downstream keyer</a> cut the letters
    out of that picture by brightness.
  </p>
  <p class="mx-prose mx-dim" style="max-width:62ch">
    Each bench below does exactly that. Source 1 is a short clip of a title card, put on bus A and
    kept off air. Bus B carries a pattern feed and is on air, and the DSK takes its key from bus A.
    The DSK controls are live, so you can move the window, change the fill and edge, or press
    REVERSE.
  </p>`;
intro.appendChild(introWrap);
main.appendChild(intro);

/** One section per example: a block card whose live pane holds one bench, or two to compare. */
function example(opts: {
  n: number;
  id: string;
  heading: string;
  title: string;
  benches: readonly { look: string; src: string; blocks: readonly string[] }[];
  hardware: string;
  modelled: string;
  sources: readonly string[];
}): void {
  const s = section({ label: `${opts.n} · ${opts.heading}`, title: opts.title, id: opts.id });
  const live = el('div');
  for (let i = 0; i < opts.benches.length; i++) {
    const b = opts.benches[i]!;
    const id = i === 0 ? `bench-${opts.id}` : `bench-${opts.id}-${i + 1}`;
    live.appendChild(liveBench({ id, look: b.look, src: b.src, blocks: b.blocks }).root);
  }
  body(s).appendChild(
    blockCard({
      title: opts.title,
      block: 'E',
      cite: 'reference §10',
      hardware: opts.hardware,
      modelled: opts.modelled,
      sources: opts.sources,
      spec: { feature: 'downstream-key.feature', scenario: 'Trimming the High Level slider cleans black lettering on a white card' },
      live,
    }),
  );
  main.appendChild(s);
}

example({
  n: 1,
  id: 'window',
  heading: 'Low and High',
  title: 'The luminance window',
  benches: [{ look: 'dsk-window', src: 'site/assets/title-window.mp4', blocks: ['mx-dsk-block'] }],
  hardware: `<p>The DSK has two level sliders, Low and High. Every pixel of the key source whose
    brightness falls between them becomes title, and everything else does not. That is the whole
    keyer: it does not know what a letter is, only how bright each pixel is.</p>`,
  modelled: `<p>The card shows five greys, each labelled with its own linear luma value. High is
    at 0.35, so the first three swatches key white and the other two stay out. Move High past
    0.46 and the fourth swatch appears. Raise Low above 0.13 and the black and dark-grey swatches
    drop out from below.</p>`,
  sources: ['site/looks.ts', 'src/core/dsk.ts'],
});

example({
  n: 2,
  id: 'lower-third',
  heading: 'white fill, border',
  title: 'A lower third',
  benches: [{ look: 'dsk-lower-third', src: 'site/assets/title-lower-third.mp4', blocks: ['mx-dsk-block'] }],
  hardware: `<p>Two lines of type at the bottom of a white card. The DSK's luminance window keeps
    everything darker than its High level, which is the letters and nothing else, and fills them
    with WHITE. A narrow border in the edge colour separates them from busy pictures.</p>`,
  modelled: `<p>The default window (0…0.42) over linear luma, a white fill and the Narrow Border
    edge in Black. Raise High past the card's brightness and the whole card keys; drop Low above
    zero and the letters hollow out.</p>`,
  sources: ['site/looks.ts', 'src/core/dsk.ts'],
});

example({
  n: 3,
  id: 'stencil',
  heading: 'REVERSE, or Nega',
  title: 'A stencil, two ways',
  benches: [
    { look: 'dsk-stencil', src: 'site/assets/title-stencil.mp4', blocks: ['mx-dsk-block'] },
    { look: 'dsk-stencil-nega', src: 'site/assets/title-stencil.mp4', blocks: ['mx-dsk-block', 'mx-digital-effect-block'] },
  ],
  hardware: `<p>REVERSE inverts the key: the card is keyed and the letters are not. With a heavy
    word on the card, the fill covers the frame and the on-air picture shows only through the
    type. There is a second route to the same picture: invert the card itself with the Nega
    effect on its bus, and the white card becomes black, which the window keys.</p>`,
  modelled: `<p>The first bench is the plain window plus one press of REVERSE, inverted in the DSK
    shader. The second has no REVERSE. Nega is on bus A, and the DSK keys bus A after its effects,
    so it sees the inverted card. The two look almost the same, because the key only sees
    brightness. Turn Nega off in the second bench and it becomes a lower third again.</p>`,
  sources: ['site/looks.ts', 'src/gpu/shaders/dsk.wgsl.ts', 'src/engine/renderer.ts'],
});

example({
  n: 4,
  id: 'graded-edge',
  heading: 'edge colour, GRADATION',
  title: 'A graded border',
  benches: [{ look: 'dsk-graded-edge', src: 'site/assets/title-stencil.mp4', blocks: ['mx-dsk-block', 'mx-matte-block'] }],
  hardware: `<p>With a WHITE fill, the border takes one of the matte colours. The Matte block's
    GRADATION button also grades that border colour down the picture, from dim at the top to full
    at the bottom.</p>`,
  modelled: `<p>The stencil card without REVERSE: white letters with a Wide Border in Red, and
    GRADATION on. The grading runs over the whole frame, not per letter, so the big word shows it
    best. Step the edge colour, or switch GRADATION off, in the Matte block.</p>`,
  sources: ['site/looks.ts', 'src/core/dsk.ts', 'src/gpu/shaders/dsk.wgsl.ts'],
});

example({
  n: 5,
  id: 'credits',
  heading: 'matte fill, moving card',
  title: 'A credit roll',
  benches: [{ look: 'dsk-credits', src: 'site/assets/title-credits.mp4', blocks: ['mx-dsk-block', 'mx-matte-block'] }],
  hardware: `<p>Credits rolled on a card that physically moved, or on a generator that scrolled.
    The keyer neither knows nor cares: it keys each frame as it arrives. With the MATTE fill the
    letters take the internal Matte generator's colour, and the edge is forced to black.</p>`,
  modelled: `<p>An eight-second scrolling clip, keyed every frame. Fill is MATTE with the matte
    colour set to Yellow, and the edge is a drop shadow, which is always black under a matte fill.
    Step the colour in the Matte block and the credits follow.</p>`,
  sources: ['site/looks.ts', 'src/core/dsk.ts', 'src/core/matte.ts'],
});

example({
  n: 6,
  id: 'credits-trail',
  heading: 'Trail, REVERSE',
  title: 'Cascading credit cards',
  benches: [{ look: 'dsk-credits-trail', src: 'site/assets/title-credits.mp4', blocks: ['mx-dsk-block', 'mx-freeze-block'] }],
  hardware: `<p>Trail draws the bus picture as a cascade of shrinking copies on a ground that fades
    to black. Put the credit card on that bus and key it with REVERSE: every copy of the card
    becomes a white card with the credits cut through it, and the black ground is left to the
    on-air picture.</p>`,
  modelled: `<p>The credit roll on bus A with Trail engaged, keyed with the plain window plus
    REVERSE over the checkerboard on bus B. Older copies darken as they decay, fall below the
    window and drop out of the title.</p>`,
  sources: ['site/looks.ts', 'src/core/digital-effect.ts', 'src/gpu/shaders/trail.wgsl.ts'],
});

example({
  n: 7,
  id: 'title-stays',
  heading: 'fade VIDEO only',
  title: 'The picture fades, the title stays',
  benches: [{ look: 'dsk-title-stays', src: 'site/assets/title-lower-third.mp4', blocks: ['mx-dsk-block', 'mx-fade-block'] }],
  hardware: `<p>Fade sits after the DSK and has separate VIDEO and DSK enables. With only VIDEO
    enabled, the picture goes to black and the title stays at full strength. That is the end of a
    programme with the caption still up. The reverse, DSK only, takes the title off and leaves the
    picture.</p>`,
  modelled: `<p>The lower-third look, then a Fade toward Black with VIDEO on and DSK and AUDIO off,
    lever at 75%. Move the fade lever, or swap the enables, to see the two elements part.</p>`,
  sources: ['site/looks.ts', 'src/core/fade.ts'],
});
