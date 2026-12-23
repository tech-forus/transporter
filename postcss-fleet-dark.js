// Fleet's dark mode has no navy. The dark theme is ~40 hard-coded navy shades in ~2,000 classes, so instead of editing them this
// step (after Tailwind) reads each blue-ish colour from a variable that only FLEET_DARK sets. Everywhere else the original applies.
// Each replacement is a warm colour of the SAME brightness, so text contrast does not change. Copy of this file: transporter repo.
const HEX = /#([0-9a-f]{6})\b(?![0-9a-f])/gi;
const RGB = /rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)\s*(?:[/,]\s*((?:var\([^()]*\)|[^()])+))?\)/gi;

const toHsl = (rgb) => {
  const [r, g, b] = rgb.map((v) => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
  if (!d) return [0, 0, l];
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, d / (1 - Math.abs(2 * l - 1)), l];
};
const toRgb = (h, s, l) => [0, 8, 4].map((n) => {
  const k = (n + h / 30) % 12;
  return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
});
const lum = (rgb) => rgb.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  .reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);

const isBlue = ([h, s]) => h >= 185 && h <= 262 && s > 0.08;
/** Warm colour with the same luminance: strong blues become amber, navy and slate become warm greys. */
export const warm = (rgb) => {
  const [, s] = toHsl(rgb);
  const [hue, sat] = s > 0.8 ? [38, 0.92] : [28, Math.min(0.2, s * 0.35)];
  let lo = 0, hi = 1;
  for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (lum(toRgb(hue, sat, mid)) < lum(rgb)) lo = mid; else hi = mid; }
  return toRgb(hue, sat, hi);
};

const plugin = ({ selector }) => ({
  postcssPlugin: 'fleet-dark',
  OnceExit(root, { Rule }) {
    const used = new Map();
    const swap = (rgb) => {
      if (!isBlue(toHsl(rgb))) return null;
      const name = `--fd-${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
      used.set(name, warm(rgb).join(' '));
      return `var(${name}, ${rgb.join(' ')})`;
    };
    root.walkDecls((d) => {
      if (d.value.includes('url(')) return;
      d.value = d.value
        .replace(RGB, (all, r, g, b, a) => { const v = swap([+r, +g, +b]); return v ? `rgb(${v}${a ? ` / ${a.trim()}` : ''})` : all; })
        .replace(HEX, (all, h) => { const v = swap([0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))); return v ? `rgb(${v})` : all; });
    });
    if (!used.size) return;
    const rule = new Rule({ selector });
    for (const [prop, value] of [...used].sort()) rule.append({ prop, value });
    root.append(rule);
  },
});
plugin.postcss = true;
export default plugin;
