// Draws the market pictures (web/public/art/*.svg): our own shapes in the site's green and purple.
import fs from 'node:fs';
const G = '#b8f04a', P = '#b79af0', INK = '#111410';
const frame = (id, body, tint = G, tint2 = P) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 270">
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1d2220"/><stop offset="1" stop-color="#15131b"/></linearGradient>
<radialGradient id="g1" cx=".22" cy=".2" r=".75"><stop offset="0" stop-color="${tint}" stop-opacity=".3"/><stop offset="1" stop-color="${tint}" stop-opacity="0"/></radialGradient>
<radialGradient id="g2" cx=".85" cy=".9" r=".7"><stop offset="0" stop-color="${tint2}" stop-opacity=".34"/><stop offset="1" stop-color="${tint2}" stop-opacity="0"/></radialGradient>
</defs>
<rect width="480" height="270" fill="url(#bg)"/><rect width="480" height="270" fill="url(#g1)"/><rect width="480" height="270" fill="url(#g2)"/>
${body}
</svg>
`;
const rep = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
const grid = `<g stroke="#fff" stroke-opacity=".06">${rep(5, (i) => `<path d="M0 ${45 + i * 45}H480"/>`)}</g>`;
const coin = (x, y, r, col, inner) => `<circle cx="${x + 7}" cy="${y + 8}" r="${r}" fill="#000" opacity=".35"/><circle cx="${x}" cy="${y}" r="${r}" fill="${col}"/><circle cx="${x}" cy="${y}" r="${r - 10}" fill="none" stroke="${INK}" stroke-opacity=".35" stroke-width="3" stroke-dasharray="3 7"/>${inner}`;
const candles = (list) => list.map(([x, top, h, up]) => `<path d="M${x + 9} ${top - 16}V${top + h + 16}" stroke="${up ? G : P}" stroke-width="3" stroke-linecap="round"/><rect x="${x}" y="${top}" width="18" height="${h}" rx="5" fill="${up ? G : P}"/>`).join('');
const art = {
  // a coin over rising candles
  bitcoin: frame('b', `${grid}${candles([[42, 168, 40, 1], [76, 150, 34, 0], [110, 132, 44, 1], [144, 112, 36, 1], [178, 118, 40, 0], [212, 88, 46, 1]])}
${coin(346, 132, 78, G, `<path d="M306 152l24-26 20 16 36-42" fill="none" stroke="${INK}" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/><path d="M364 98h24v24" fill="none" stroke="${INK}" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>`)}`),
  // stacked glass blocks
  ethereum: frame('e', `${grid}${[[240, 196, P, .55], [240, 146, P, .8], [240, 96, G, 1]].map(([x, y, c, o]) => `<g opacity="${o}"><path d="M${x} ${y - 38}l92 38-92 38-92-38z" fill="${c}"/><path d="M${x - 92} ${y}v20l92 38v-20z" fill="${c}" opacity=".55"/><path d="M${x + 92} ${y}v20l-92 38v-20z" fill="${c}" opacity=".32"/></g>`).join('')}
<g fill="${G}"><circle cx="84" cy="84" r="6"/><circle cx="398" cy="66" r="8"/><circle cx="412" cy="214" r="5" fill="${P}"/><circle cx="66" cy="206" r="8" fill="${P}"/></g>
<g stroke="#fff" stroke-opacity=".22" stroke-width="2" fill="none"><path d="M84 84L148 96M398 66L332 96M412 214L332 200M66 206L148 200"/></g>`, P, G),
  // sun and fast waves
  solana: frame('s', `<circle cx="240" cy="128" r="66" fill="${G}"/><clipPath id="sun"><circle cx="240" cy="128" r="67"/></clipPath><g fill="#1a1d1b" clip-path="url(#sun)">${rep(4, (i) => `<rect x="160" y="${126 + i * 18}" width="160" height="${4 + i * 2.5}"/>`)}</g>
<g fill="none" stroke-linecap="round" stroke-width="10">${rep(4, (i) => `<path d="M${-20 + i * 14} ${204 + i * 20}c60-34 100 30 160 0s100 30 160 0 100 30 200-6" stroke="${i % 2 ? G : P}" stroke-opacity="${.95 - i * .2}"/>`)}</g>`),
  // a friendly machine face made of a network
  ai: frame('a', `<g stroke="#fff" stroke-opacity=".2" stroke-width="2">${[[70, 70], [60, 190], [120, 130], [410, 66], [424, 186], [360, 130]].map(([x, y]) => `<path d="M${x} ${y}L240 134"/>`).join('')}</g>
<g>${[[70, 70, G], [60, 190, P], [120, 130, G], [410, 66, P], [424, 186, G], [360, 130, P]].map(([x, y, c]) => `<circle cx="${x}" cy="${y}" r="10" fill="${c}"/>`).join('')}</g>
<path d="M240 42v26" stroke="${G}" stroke-width="6" stroke-linecap="round"/><circle cx="240" cy="38" r="9" fill="${G}"/>
<rect x="152" y="68" width="176" height="136" rx="42" fill="#262b28" stroke="${G}" stroke-width="5"/>
<rect x="174" y="98" width="132" height="58" rx="29" fill="${INK}"/><circle cx="212" cy="127" r="13" fill="${G}"/><circle cx="268" cy="127" r="13" fill="${P}"/>
<path d="M214 178h52" stroke="#fff" stroke-opacity=".5" stroke-width="6" stroke-linecap="round" stroke-dasharray="1 13"/>`),
  // a shopping basket with a price line climbing out of it
  economy: frame('c', `${grid}<g>${[[60, 60], [94, 84], [128, 106]].map(([x, h], i) => `<rect x="${x}" y="${222 - h}" width="24" height="${h}" rx="7" fill="${P}" opacity="${.45 + i * .2}"/>`).join('')}</g>
<path d="M208 128h196l-22 94a14 14 0 0 1-14 11H244a14 14 0 0 1-14-11z" fill="#262b28" stroke="${G}" stroke-width="6" stroke-linejoin="round"/>
<g stroke="${G}" stroke-width="5" stroke-linecap="round" opacity=".75"><path d="M262 152l8 58M306 152v58M350 152l-8 58"/></g>
<path d="M240 126l40-66M372 126l-40-66" stroke="${G}" stroke-width="7" stroke-linecap="round"/>
<g transform="rotate(14 410 76)"><path d="M378 52h44l24 24-24 24h-44a8 8 0 0 1-8-8V60a8 8 0 0 1 8-8z" fill="${P}"/><circle cx="424" cy="76" r="6" fill="${INK}"/><path d="M384 86l22-20M386 68h.1M404 84h.1" stroke="${INK}" stroke-width="6" stroke-linecap="round"/></g>`),
  // a globe with signals
  news: frame('n', `<g fill="none" stroke="${P}" stroke-width="6" stroke-linecap="round">${[100, 122].map((r, i) => `<path d="M${240 + r * .77} ${135 - r * .64}A${r} ${r} 0 0 1 ${240 + r * .77} ${135 + r * .64}" opacity="${.9 - i * .4}"/><path d="M${240 - r * .77} ${135 - r * .64}A${r} ${r} 0 0 0 ${240 - r * .77} ${135 + r * .64}" opacity="${.9 - i * .4}"/>`).join('')}</g>
<circle cx="240" cy="135" r="78" fill="#262b28" stroke="${G}" stroke-width="6"/><g fill="none" stroke="${G}" stroke-width="4" opacity=".8"><ellipse cx="240" cy="135" rx="36" ry="78"/><path d="M162 135h156M174 96h132M174 174h132"/></g><circle cx="272" cy="96" r="10" fill="${P}"/>`),
  // a ballot box in green and white before two rivers that meet
  nigeria: frame('ng', `<path d="M-10 60C110 80 150 150 236 160S230 230 236 280" fill="none" stroke="#3a9b63" stroke-opacity=".55" stroke-width="16"/><path d="M490 70C370 80 330 150 236 160" fill="none" stroke="#3a9b63" stroke-opacity=".55" stroke-width="16"/>
<g transform="rotate(-7 240 66)"><rect x="198" y="26" width="84" height="100" rx="8" fill="#f4f5ef"/><path d="M222 72l14 15 26-32" fill="none" stroke="#2c8a55" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/></g>
<rect x="134" y="112" width="212" height="22" rx="11" fill="#f4f5ef"/><rect x="190" y="119" width="100" height="8" rx="4" fill="${INK}"/>
<path d="M148 134h184v86a16 16 0 0 1-16 16H164a16 16 0 0 1-16-16z" fill="#2c8a55"/><path d="M209 134h62v102h-62z" fill="#f4f5ef"/>`, '#4cc47f', G),
  // a dome on steps, with stripes and stars
  'united-states': frame('us', `<g stroke-width="12" stroke-opacity=".28">${rep(4, (i) => `<path d="M0 ${52 + i * 44}H480" stroke="${i % 2 ? '#7f9cf0' : '#e8766e'}"/>`)}</g>
<path d="M240 34v20" stroke="#f4f5ef" stroke-width="6" stroke-linecap="round"/><path d="M176 122a64 68 0 0 1 128 0z" fill="#f4f5ef"/><rect x="164" y="122" width="152" height="14" rx="5" fill="#c9cdd6"/>
<g fill="#f4f5ef">${rep(6, (i) => `<rect x="${174 + i * 25}" y="140" width="14" height="48" rx="3"/>`)}</g>
<g fill="#c9cdd6"><rect x="150" y="190" width="180" height="14" rx="4"/><rect x="128" y="208" width="224" height="14" rx="4"/><rect x="104" y="226" width="272" height="14" rx="4"/></g>
<g fill="#7f9cf0">${[[92, 92], [388, 92], [66, 166], [414, 166]].map(([x, y]) => `<path transform="translate(${x} ${y})" d="M0-15l4.4 9.9 10.8 1-8.1 7.2 2.4 10.6L0 8.1l-9.5 5.6 2.4-10.6-8.1-7.2 10.8-1z"/>`).join('')}</g>`, '#7f9cf0', '#e8766e'),
  // a ball on a pitch
  football: frame('fb', `<g fill="none" stroke="#fff" stroke-opacity=".16" stroke-width="4"><path d="M0 228H480M240 0V270"/><circle cx="240" cy="135" r="112"/><path d="M0 60h64v150H0M480 60h-64v150h64"/></g>
<circle cx="248" cy="144" r="80" fill="#000" opacity=".35"/><circle cx="240" cy="135" r="80" fill="#f4f5ef"/><clipPath id="ball"><circle cx="240" cy="135" r="80"/></clipPath>
<g clip-path="url(#ball)" fill="${INK}"><path d="M240 104l30 22-11 35h-38l-11-35z"/><path d="M240 40l26 18-26 18-26-18zM322 100l-4 34-28-8 4-30zM158 100l4 34 28-8-4-30zM292 206l-32 6 6-30 26-4zM188 206l32 6-6-30-26-4z"/><path d="M240 76v28M290 126l-20 0M190 126l20 0M266 182l-7-21M214 182l7-21" stroke="${INK}" stroke-width="5"/></g>`, G, '#4cc47f'),
  // a microphone and sound waves
  music: frame('m', `<g stroke-width="10" stroke-linecap="round">${[[52, 30], [84, 62], [116, 96], [148, 54], [332, 54], [364, 96], [396, 62], [428, 30]].map(([x, h], i) => `<path d="M${x} ${135 - h / 2}v${h}" stroke="${i % 2 ? P : G}" stroke-opacity=".85"/>`).join('')}</g>
<g transform="rotate(14 240 135)"><path d="M224 118h32l-7 116a9 9 0 0 1-18 0z" fill="#f4f5ef"/><rect x="194" y="98" width="92" height="22" rx="11" fill="${P}"/><path d="M198 98a42 48 0 0 1 84 0z" fill="${G}"/><path d="M206 78h68M200 90h80M222 56v42M240 50v48M258 56v42" stroke="${INK}" stroke-opacity=".4" stroke-width="3"/><circle cx="240" cy="146" r="6" fill="${INK}"/></g>`),
  // a clapper board and film strips
  film: frame('f', `<g fill="#fff" fill-opacity=".1">${rep(10, (i) => `<rect x="${8 + i * 48}" y="14" width="28" height="18" rx="4"/><rect x="${8 + i * 48}" y="238" width="28" height="18" rx="4"/>`)}</g>
<rect x="150" y="116" width="180" height="104" rx="14" fill="#262b28" stroke="${G}" stroke-width="6"/><path d="M218 146l44 23-44 23z" fill="${P}"/>
<g transform="rotate(-11 152 108)"><clipPath id="bar"><rect x="148" y="78" width="186" height="30" rx="8"/></clipPath><rect x="148" y="78" width="186" height="30" rx="8" fill="#f4f5ef"/><g clip-path="url(#bar)" fill="${INK}">${rep(5, (i) => `<path d="M${160 + i * 40} 78h20l-16 30h-20z"/>`)}</g></g>`),
  // speech bubbles with lines of text
  internet: frame('i', `<path d="M96 62h196a20 20 0 0 1 20 20v64a20 20 0 0 1-20 20H168l-36 30v-30H96a20 20 0 0 1-20-20V82a20 20 0 0 1 20-20z" fill="${G}"/><path d="M112 98h164M112 128h106" stroke="${INK}" stroke-width="11" stroke-linecap="round"/>
<path d="M250 132h134a18 18 0 0 1 18 18v50a18 18 0 0 1-18 18h-10v26l-32-26h-92a18 18 0 0 1-18-18v-50a18 18 0 0 1 18-18z" fill="${P}" stroke="#17191a" stroke-width="7"/><g fill="${INK}"><circle cx="282" cy="175" r="8"/><circle cx="317" cy="175" r="8"/><circle cx="352" cy="175" r="8"/></g>`),
  // three bars of gold
  gold: frame('au', `${grid}${[[150, 172], [262, 172], [206, 108]].map(([x, y]) => `<path d="M${x - 38} ${y + 56}l16-44h88l16 44z" transform="translate(16 0)" fill="#f2c94c"/><path d="M${x - 6} ${y + 12}l10-14h64l10 14z" fill="#ffe08a"/><path d="M${x + 10} ${y + 34}h44" stroke="#8a6a14" stroke-width="6" stroke-linecap="round"/>`).join('')}
<g fill="#fff3c4"><path d="M372 62l6 16 16 6-16 6-6 16-6-16-16-6 16-6zM98 88l4 11 11 4-11 4-4 11-4-11-11-4 11-4z"/></g>`, '#f2c94c', G),
  // one big silver bar with small ones behind it
  silver: frame('ag', `${grid}${[[118, 178, .55], [362, 178, .55]].map(([x, y, o]) => `<g opacity="${o}"><path d="M${x - 62} ${y + 40}l16-46h92l16 46z" fill="#aeb8c6"/><path d="M${x - 46} ${y - 6}l12-14h68l12 14z" fill="#e6ebf2"/></g>`).join('')}
<path d="M128 222l30-92h164l30 92z" fill="#c3ccd8"/><path d="M158 130l24-28h116l24 28z" fill="#f1f4f8"/><path d="M176 150h128l16 52H160z" fill="none" stroke="#6d7889" stroke-width="5" stroke-linejoin="round"/><path d="M206 176h68" stroke="#6d7889" stroke-width="9" stroke-linecap="round"/>
<g fill="#fff"><path d="M338 62l6 16 16 6-16 6-6 16-6-16-16-6 16-6zM120 82l4 11 11 4-11 4-4 11-4-11-11-4 11-4z"/></g>`, '#c3ccd8', P),
  // coins with their short name over a line that climbs
  hyperliquid: frame('h', `${grid}<path d="M20 214l70-34 54 18 60-66 52 24 70-70 60 22 90-66" fill="none" stroke="${P}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" opacity=".7"/>${coin(240, 135, 78, G, `<text x="240" y="151" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-weight="700" font-size="44" fill="${INK}">HYPE</text>`)}`),
  xrp: frame('x', `${grid}<path d="M20 96l70 34 54-18 60 66 52-24 70 40 60-52 90 26" fill="none" stroke="${G}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" opacity=".7"/>${coin(240, 135, 78, P, `<text x="240" y="152" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-weight="700" font-size="48" fill="${INK}">XRP</text>`)}`, P, G),
  // a gauge from fear to greed
  'fear-greed': frame('fg', `<g fill="none" stroke-width="34"><path d="M112 206a128 128 0 0 1 37.500-90.500" stroke="${P}"/><path d="M157 108a128 128 0 0 1 78-30" stroke="${P}" stroke-opacity=".5"/><path d="M245 78a128 128 0 0 1 78 30" stroke="${G}" stroke-opacity=".5"/><path d="M330.500 115.500a128 128 0 0 1 37.500 90.500" stroke="${G}"/></g>
<path d="M232 200l-46-74 62 62z" fill="#f4f5ef"/><circle cx="240" cy="206" r="20" fill="#f4f5ef"/><circle cx="240" cy="206" r="8" fill="${INK}"/>`, P, G),
  // money going into a box and out of it
  'etf-flows': frame('ef', `${grid}<rect x="196" y="82" width="88" height="112" rx="16" fill="#262b28" stroke="#f4f5ef" stroke-opacity=".7" stroke-width="6"/><circle cx="240" cy="138" r="22" fill="none" stroke="#f4f5ef" stroke-opacity=".7" stroke-width="6"/><path d="M240 121v34M223 138h34" stroke="#f4f5ef" stroke-opacity=".7" stroke-width="6" stroke-linecap="round"/>
<g fill="none" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"><path d="M120 112h54M154 92l20 20-20 20" stroke="${G}"/><path d="M306 164h54M340 144l20 20-20 20" stroke="${P}"/></g><g><circle cx="80" cy="112" r="14" fill="${G}"/><circle cx="40" cy="112" r="10" fill="${G}" opacity=".6"/><circle cx="400" cy="164" r="14" fill="${P}"/><circle cx="440" cy="164" r="10" fill="${P}" opacity=".6"/></g>`),
  // blocks stacked under a line to reach
  'arc-total': frame('at', `<path d="M54 74h372" stroke="#f4f5ef" stroke-opacity=".75" stroke-width="5" stroke-linecap="round" stroke-dasharray="4 14"/>${[[118, 4, P, .55], [178, 5, P, .8], [238, 6, G, .85]].map(([x, n, c, o]) => rep(n, (i) => `<rect x="${x}" y="${210 - i * 25}" width="52" height="20" rx="6" fill="${c}" opacity="${o}"/>`)).join('')}
<path d="M334 224v-104M312 142l22-22 22 22" fill="none" stroke="${G}" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>`),
  // a coin beside two equal stacks and a line to compare them with
  'usdc-supply': frame('us', `${grid}${[[278, P], [326, G]].map(([x, c]) => rep(5, (i) => `<rect x="${x}" y="${192 - i * 22}" width="42" height="17" rx="6" fill="${c}" opacity=".85"/>`)).join('')}
<path d="M274 88h98" stroke="#f4f5ef" stroke-opacity=".8" stroke-width="5" stroke-linecap="round" stroke-dasharray="4 11"/>${coin(190, 135, 70, G, `<text x="190" y="149" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-weight="700" font-size="38" fill="${INK}">USDC</text>`)}`),
  // a new coin on its way up to a line
  'var-token': frame('vt', `${grid}<path d="M54 52h372" stroke="#f4f5ef" stroke-opacity=".75" stroke-width="5" stroke-linecap="round" stroke-dasharray="4 14"/><g stroke="${G}" stroke-width="9" stroke-linecap="round" opacity=".7"><path d="M200 232v14M240 238v18M280 232v14"/></g>
<g fill="none" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"><path d="M92 206v-92M66 140l26-26 26 26" stroke="${P}"/><path d="M388 206v-92M362 140l26-26 26 26" stroke="${G}"/></g>${coin(240, 146, 72, P, `<text x="240" y="162" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-weight="700" font-size="46" fill="${INK}">VAR</text>`)}`, P, G),
  // a share price climbing over bars
  shares: frame('sh', `${grid}<g>${[[96, 58], [146, 86], [196, 72], [246, 112], [296, 130], [346, 158]].map(([x, h], i) => `<rect x="${x}" y="${232 - h}" width="34" height="${h}" rx="8" fill="${P}" opacity="${.35 + i * .1}"/>`).join('')}</g>
<path d="M92 156l56-34 50 16 54-46 50 6 70-54" fill="none" stroke="${G}" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/><path d="M340 38h38v38" fill="none" stroke="${G}" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>`),
  // steps of points, a ball on the top one
  'league-points': frame('lp', `${grid}${[[70, 46], [142, 78], [214, 110], [286, 142]].map(([x, h], i) => `<rect x="${x}" y="${238 - h}" width="64" height="${h}" rx="10" fill="${i === 3 ? G : P}" opacity="${[.45, .62, .8, 1][i]}"/>`).join('')}
<path d="M84 158l68-34 70-32" fill="none" stroke="#f4f5ef" stroke-opacity=".7" stroke-width="6" stroke-linecap="round" stroke-dasharray="2 14"/><circle cx="318" cy="58" r="34" fill="#f4f5ef"/><path d="M318 43l14 10-5 17h-18l-5-17z" fill="${INK}"/><path d="M318 43V26M332 53l17-5M327 70l10 15M309 70l-10 15M304 53l-17-5" stroke="${INK}" stroke-width="4" stroke-linecap="round"/><path d="M392 96v104M366 122l26-26 26 26" fill="none" stroke="${G}" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>`),
  // a month with a ball and marks for won matches
  'league-wins': frame('lw', `<rect x="112" y="48" width="256" height="184" rx="22" fill="#262b28" stroke="#f4f5ef" stroke-opacity=".75" stroke-width="6"/><path d="M112 96h256" stroke="#f4f5ef" stroke-opacity=".75" stroke-width="6"/><path d="M172 32v34M308 32v34" stroke="${G}" stroke-width="12" stroke-linecap="round"/>
<g fill="#fff" fill-opacity=".12">${rep(8, (i) => `<rect x="${134 + (i % 4) * 56}" y="${114 + Math.floor(i / 4) * 56}" width="44" height="44" rx="10"/>`)}</g>
<g fill="none" stroke="${G}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"><path d="M146 137l8 9 14-19M258 193l8 9 14-19"/></g><g stroke="${P}" stroke-width="8" stroke-linecap="round"><path d="M260 136h16M148 192h16"/></g><circle cx="346" cy="206" r="40" fill="#f4f5ef"/><path d="M346 188l17 12-6 20h-22l-6-20z" fill="${INK}"/><path d="M346 188v-21M363 200l21-6M357 220l12 17M335 220l-12 17M329 200l-21-6" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>`),
  // many shares in one basket, under a line to reach
  'index-fund': frame('if', `${grid}<path d="M60 62h360" stroke="#f4f5ef" stroke-opacity=".75" stroke-width="5" stroke-linecap="round" stroke-dasharray="4 14"/>${[[128, 62], [160, 88], [192, 74], [224, 104], [256, 92], [288, 118], [320, 106]].map(([x, h], i) => `<rect x="${x}" y="${190 - h}" width="24" height="${h}" rx="7" fill="${i % 2 ? G : P}"/>`).join('')}
<path d="M96 158h288l-26 70a16 16 0 0 1-15 10H137a16 16 0 0 1-15-10z" fill="#262b28" stroke="${G}" stroke-width="6" stroke-linejoin="round"/><path d="M150 184h180M160 210h160" stroke="${G}" stroke-opacity=".45" stroke-width="5" stroke-linecap="round"/>`),
  // a chip with a price line across it
  'tech-fund': frame('tf', `${grid}<g stroke="${P}" stroke-width="9" stroke-linecap="round">${rep(4, (i) => `<path d="M${186 + i * 36} 50V28M${186 + i * 36} 242v-22M146 ${82 + i * 36}h-24M358 ${82 + i * 36}h-24"/>`)}</g><rect x="150" y="52" width="180" height="166" rx="24" fill="#262b28" stroke="${P}" stroke-width="6"/>
<path d="M36 206l80-30 58 14 52-62 42 26 58-70 40 16 70-54" fill="none" stroke="${G}" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/><path d="M402 42h36v36" fill="none" stroke="${G}" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>`, P, G),
  // cinema tickets and stacks of coins
  'box-office': frame('bo', `${grid}<g transform="rotate(-12 180 130)"><path d="M70 84h210v26a18 18 0 0 0 0 36v26H70v-26a18 18 0 0 0 0-36z" fill="${P}"/><path d="M226 92v72" stroke="${INK}" stroke-width="5" stroke-linecap="round" stroke-dasharray="1 13"/><path d="M130 106l40 22-40 22z" fill="${INK}"/></g>
${[[300, 3, .6], [352, 5, .85], [404, 7, 1]].map(([x, n, o]) => rep(n, (i) => `<rect x="${x}" y="${216 - i * 23}" width="44" height="18" rx="7" fill="${G}" opacity="${o}"/>`)).join('')}`, P, G),
  // a clock tower by a river
  'united-kingdom': frame('uk', `<g fill="none" stroke-linecap="round" stroke-width="10">${rep(3, (i) => `<path d="M-10 ${222 + i * 18}c60-20 100 16 160 0s100 16 160 0 100 16 190-4" stroke="${i % 2 ? '#7f9cf0' : '#e8766e'}" stroke-opacity="${.6 - i * .14}"/>`)}</g>
<path d="M208 72l32-46 32 46z" fill="#7f9cf0"/><rect x="204" y="72" width="72" height="138" rx="4" fill="#f4f5ef"/><rect x="196" y="72" width="88" height="12" rx="4" fill="#c9cdd6"/><circle cx="240" cy="118" r="25" fill="${INK}"/><circle cx="240" cy="118" r="19" fill="#f4f5ef"/><path d="M240 106v12l9 6" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
<g fill="#c9cdd6"><rect x="216" y="154" width="10" height="44" rx="4"/><rect x="235" y="154" width="10" height="44" rx="4"/><rect x="254" y="154" width="10" height="44" rx="4"/></g><g fill="#c9cdd6" opacity=".45"><rect x="110" y="164" width="86" height="46" rx="4"/><rect x="284" y="164" width="86" height="46" rx="4"/></g>`, '#7f9cf0', '#e8766e'),
};
for (const [name, svg] of Object.entries(art)) fs.writeFileSync(new URL(`../web/public/art/${name}.svg`, import.meta.url), svg);
console.log(Object.keys(art).join(' '));
