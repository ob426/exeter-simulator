/**
 * A stylised, hand-drawn-feeling SVG map of Exeter.
 * Not to scale and not traced from any map product: it is an
 * impression of the city (river to the west, the walled centre, the
 * campus up the hill and the estuary heading off to the coast).
 */

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function trees(points) {
  return points.map(([x, y, r = 9]) => `
    <g class="tree" transform="translate(${x} ${y})">
      <rect x="-1.5" y="${r - 2}" width="3" height="7" rx="1" class="trunk"/>
      <circle r="${r}" class="canopy"/>
    </g>`).join('');
}

function houses(points) {
  return points.map(([x, y, w = 18, h = 14]) => `
    <g class="house" transform="translate(${x} ${y})">
      <rect x="${-w / 2}" y="0" width="${w}" height="${h}" rx="1.5"/>
      <path d="M${-w / 2 - 2} 1 L0 ${-h * 0.6} L${w / 2 + 2} 1 Z" class="roof"/>
    </g>`).join('');
}

export function buildMapSVG(locations) {
  const pins = locations.map((loc, i) => `
    <g class="pin" data-loc="${loc.id}" role="button" tabindex="0"
       aria-label="${esc(loc.name)} (shortcut ${i + 1})" transform="translate(${loc.x} ${loc.y})">
      <circle class="pin-halo" r="34"/>
      <circle class="pin-bg" r="24"/>
      <text class="pin-icon" y="8" aria-hidden="true">${loc.icon}</text>
      <g class="pin-tag" aria-hidden="true">
        <rect x="-50" y="29" width="100" height="22" rx="11"/>
        <text y="44">${esc(loc.short)}</text>
      </g>
      <text class="pin-key" x="20" y="-17" aria-hidden="true">${i + 1}</text>
    </g>`).join('');

  return `
<svg viewBox="0 0 800 560" class="map-svg" role="group" aria-labelledby="map-title map-desc" xmlns="http://www.w3.org/2000/svg">
  <title id="map-title">Illustrated map of Exeter</title>
  <desc id="map-desc">A stylised map. Choose a place to see what you can do there. Number keys 1 to 8 also select places.</desc>
  <defs>
    <pattern id="grass" width="16" height="16" patternUnits="userSpaceOnUse">
      <rect width="16" height="16" class="land"/>
      <path d="M3 12 l1.5 -3 l1.5 3 M10 6 l1.5 -3 l1.5 3" class="grass-tuft"/>
    </pattern>
    <linearGradient id="water" x1="0" x2="1" y1="0" y2="1">
      <stop offset="0" class="water-a"/>
      <stop offset="1" class="water-b"/>
    </linearGradient>
  </defs>

  <rect width="800" height="560" fill="url(#grass)"/>

  <!-- Hills to the north -->
  <path d="M0 70 Q120 10 240 60 T470 40 T800 70 L800 0 L0 0 Z" class="hill hill-far"/>
  <path d="M180 150 Q330 40 500 130 L500 160 L180 160 Z" class="hill hill-campus"/>

  <!-- Roads -->
  <g class="roads">
    <path d="M330 140 C350 190 380 210 430 250 S490 290 520 300"/>
    <path d="M190 222 C260 240 330 250 420 262"/>
    <path d="M520 300 C580 320 620 350 660 392"/>
    <path d="M500 300 C560 250 590 210 612 180"/>
    <path d="M478 378 C450 420 420 450 384 470"/>
    <path d="M300 300 L640 290" class="road-main"/>
  </g>

  <!-- Railway -->
  <g class="rail">
    <path d="M0 196 C80 200 130 214 168 222 C230 236 260 300 300 360 C340 420 480 470 560 500 C640 528 720 536 800 548"/>
  </g>

  <!-- River Exe and the canal -->
  <path d="M110 0 C150 90 200 160 238 250 C276 340 300 420 350 480 C400 530 520 548 620 560 L560 560 C470 548 380 530 330 486 C280 440 252 350 220 262 C186 170 136 90 86 0 Z" class="river" fill="url(#water)"/>
  <path d="M372 498 C430 530 520 548 600 560" class="canal"/>
  <text class="map-label water-label" transform="translate(214 330) rotate(68)">River Exe</text>

  <!-- City wall around the old centre -->
  <path d="M370 210 C420 196 500 214 548 250 C580 290 574 360 540 402 C500 432 440 428 410 398 C380 360 360 300 370 210 Z" class="city-wall"/>
  <text class="map-label wall-label" x="364" y="352" text-anchor="end">old city wall</text>

  <!-- Parks -->
  <ellipse cx="392" cy="236" rx="58" ry="34" class="park"/>
  <ellipse cx="478" cy="384" rx="62" ry="30" class="park"/>
  <ellipse cx="300" cy="100" rx="120" ry="30" class="park park-campus"/>

  ${trees([[350, 222], [430, 220], [366, 256], [420, 256], [252, 92], [270, 120], [380, 84], [410, 116], [220, 116], [690, 120], [720, 150], [96, 300], [120, 360], [700, 470], [740, 440], [580, 120]])}

  <!-- Cathedral silhouette -->
  <g class="cathedral" transform="translate(478 340)">
    <rect x="-34" y="-16" width="68" height="22" rx="2"/>
    <rect x="-40" y="-40" width="14" height="46" rx="1"/>
    <rect x="26" y="-40" width="14" height="46" rx="1"/>
    <path d="M-40 -40 h14 v-4 h-14 z M26 -40 h14 v-4 h-14 z" class="crenel"/>
    <path d="M-26 -16 L0 -28 L26 -16 Z" class="roof"/>
  </g>

  <!-- Town houses -->
  ${houses([[450, 300, 16, 12], [530, 330, 18, 14], [430, 330, 14, 12], [620, 360, 18, 14], [690, 360, 16, 12], [700, 410, 18, 14], [620, 420, 16, 12], [560, 200, 16, 12], [520, 160, 14, 12], [140, 260, 16, 12], [310, 400, 16, 12], [600, 250, 18, 12]])}

  <!-- Quayside warehouses and boats -->
  <g class="quay-buildings">
    <rect x="410" y="440" width="44" height="22" rx="2"/>
    <rect x="456" y="446" width="30" height="16" rx="2"/>
  </g>
  <g class="boat" transform="translate(330 506) rotate(-10)">
    <path d="M-16 0 L16 0 L10 7 L-10 7 Z"/>
    <path d="M0 -18 L0 0 M0 -18 L11 -3 L0 -3" class="sail"/>
  </g>
  <g class="boat" transform="translate(540 538) rotate(-4)">
    <path d="M-12 0 L12 0 L8 5 L-8 5 Z"/>
  </g>

  <!-- To the coast -->
  <g class="coast-sign" transform="translate(704 516)">
    <rect x="-86" y="-18" width="172" height="30" rx="6"/>
    <text y="2">to Exmouth &amp; the sea →</text>
  </g>

  <!-- Compass -->
  <g class="compass" transform="translate(64 486)" aria-hidden="true">
    <circle r="30"/>
    <path d="M0 -24 L7 0 L0 24 L-7 0 Z" class="needle"/>
    <path d="M0 -24 L7 0 L-7 0 Z" class="needle-n"/>
    <text y="-34">N</text>
  </g>

  <!-- Time of day and weather overlays (driven by CSS classes) -->
  <rect width="800" height="560" class="night-overlay"/>
  <g class="stars" aria-hidden="true">
    <circle cx="80" cy="40" r="1.6"/><circle cx="200" cy="24" r="1.2"/><circle cx="420" cy="18" r="1.6"/>
    <circle cx="560" cy="34" r="1.2"/><circle cx="700" cy="22" r="1.8"/><circle cx="760" cy="60" r="1.2"/>
  </g>

  <g class="pins">${pins}</g>
</svg>`;
}
