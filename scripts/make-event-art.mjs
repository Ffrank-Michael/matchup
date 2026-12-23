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
};
for (const [name, svg] of Object.entries(art)) fs.writeFileSync(new URL(`../web/public/art/${name}.svg`, import.meta.url), svg);
console.log(Object.keys(art).join(' '));
