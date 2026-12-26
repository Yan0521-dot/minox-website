/* ==========================================================================
   Doodle kit — hand-drawn line icons used for the background pattern and
   the sneak-peek tee print. Every doodle sits in a 60 x 60 box.
   ========================================================================== */
window.MINOX = window.MINOX || {};

(function () {
  const D = [
    'M30 5l7 17 18 2-14 12 5 19-16-11-16 11 5-19L5 24l18-2z',                                   // star
    'M7 30a23 23 0 1 0 46 0a23 23 0 1 0-46 0M23 23v5M37 23v5M19 37q11 11 22 0',               // smiley
    'M30 30c0-5 6-5 6 0 0 9-13 9-13 0 0-14 20-14 20 0 0 19-27 19-27 0 0-23 34-23 34 0',         // spiral
    'M4 32c6-12 10 12 16 0s10 12 16 0 10 12 16 0',                                             // squiggle
    'M30 50C11 37 6 22 16 14c7-5 12 0 14 6 2-6 7-11 14-6 10 8 5 23-14 36z',                   // heart
    'M6 48C20 41 31 27 48 12M35 11l13 1-1 13',                                                 // arrow
    'M35 4L16 34h14l-6 22 22-32H32z',                                                          // bolt
    'M14 44h32c8 0 10-12 2-14 0-10-14-12-18-4-6-6-17-2-14 6-8 1-8 12-2 12z',                  // cloud
    'M26 26a4 4 0 1 0 8 0a4 4 0 1 0-8 0M30 22c-7-12 7-12 0 0M34 26c12-6 12 7 0 0M30 30c7 12-7 12 0 0M26 26c-12 6-12-7 0 0M30 32v24M30 46c6-6 10-4 12-2', // flower
    'M4 30q26-24 52 0q-26 24-52 0zM24 30a6 6 0 1 0 12 0a6 6 0 1 0-12 0',                       // eye
    'M21 30a9 9 0 1 0 18 0a9 9 0 1 0-18 0M30 5v9M30 46v9M5 30h9M46 30h9M12 12l7 7M41 41l7 7M48 12l-7 7M19 41l-7 7', // sun
    'M8 46L12 18l10 13 8-19 8 19 10-13 4 28z',                                                 // crown
    'M30 6q3 21 24 24q-21 3-24 24q-3-21-24-24q21-3 24-24z',                                    // sparkle
    'M4 40l8-16 8 16 8-16 8 16 8-16 8 16',                                                     // zigzag
    'M6 42c10-32 21 21 31-6s-11-19-4 1 16 19 21-1',                                            // scribble
    'M19 30a11 11 0 1 0 22 0a11 11 0 1 0-22 0M5 36c10 6 40-2 50-14',                           // planet
    'M24 46V13l22-6v33M14 46a7 5 0 1 0 14 0a7 5 0 1 0-14 0M36 40a7 5 0 1 0 14 0a7 5 0 1 0-14 0', // note
    'M10 10l12 12M22 10L10 22M38 38l12 12M50 38L38 50M44 14a3 3 0 1 0 0.1 0M16 44a3 3 0 1 0 0.1 0', // marks
  ];

  // Small seeded random so the pattern is the same on every visit.
  function rng(seed) {
    return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  }

  function group(i, x, y, s, r, w) {
    return `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s}) translate(-30 -30)"><path d="${D[i % D.length]}" stroke-width="${w / s}"/></g>`;
  }

  // Background tile: jittered grid of doodles.
  function pattern(color, size = 520, cells = 5, seed = 7) {
    const rand = rng(seed);
    const step = size / cells;
    let out = '';
    let i = 0;
    const order = D.map((_, k) => k).sort(() => rand() - 0.5);
    for (let row = 0; row < cells; row++) {
      for (let col = 0; col < cells; col++) {
        const x = col * step + step / 2 + (rand() - 0.5) * step * 0.35;
        const y = row * step + step / 2 + (rand() - 0.5) * step * 0.35;
        out += group(order[i % order.length], x, y, 0.7 + rand() * 0.45, Math.round((rand() - 0.5) * 50), 2);
        i++;
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><g fill="none" stroke="${color}" stroke-linecap="round" stroke-linejoin="round">${out}</g></svg>`;
  }

  function toUrl(svg) {
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  }

  // Doodle print for the tee chest (in the tee's 400 x 420 viewBox).
  function teePrint(color) {
    const rand = rng(21);
    const spots = [
      [150, 128], [200, 118], [250, 130], [130, 175], [178, 168], [225, 172], [272, 178],
      [150, 222], [205, 220], [256, 226], [132, 268], [182, 266], [232, 270], [276, 268],
      [158, 312], [210, 314], [258, 310],
    ];
    const g = spots.map(([x, y], i) => group((i * 5 + 3) % D.length, x, y, 0.58 + rand() * 0.18, Math.round((rand() - 0.5) * 40), 2.6)).join('');
    return `<g fill="none" stroke="${color}" stroke-linecap="round" stroke-linejoin="round">${g}</g>`;
  }

  // Tee illustration. tone: 'white' (white tee, black doodles) or 'black'.
  function tee(tone = 'white') {
    const tones = {
      white: ['#f3f2ee', '#0b0b0b', 'rgba(0,0,0,.07)'],
      black: ['#141414', '#f3f2ee', 'rgba(255,255,255,.06)'],
      stone: ['#bdbab2', '#0b0b0b', 'rgba(0,0,0,.08)'],
    };
    const [fill, line, shade] = tones[tone] || tones.white;
    return `<svg viewBox="0 0 400 420" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="MINOX Doodle tee sneak peek">
      <path d="M140 34c14 22 106 22 120 0l92 40 40 92-62 30-18-34v236H88V162l-18 34-62-30 40-92z" fill="${fill}" stroke="${line}" stroke-width="3" stroke-linejoin="round"/>
      <path d="M140 34c14 34 106 34 120 0" fill="none" stroke="${line}" stroke-width="3"/>
      <path d="M88 162v236h40V160zM312 162v236h-36V160z" fill="${shade}"/>
      ${teePrint(line)}
      <text x="204" y="372" text-anchor="middle" font-family="'Permanent Marker',cursive" font-size="22" fill="${line}" transform="rotate(-4 204 372)">minox doodle</text>
    </svg>`;
  }

  MINOX.doodles = { pattern, toUrl, tee, paths: D };
})();
