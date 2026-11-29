import { readFile } from 'node:fs/promises';
import { themes } from '../js/common.mjs';

const css = await readFile(new URL('../css/theme.css', import.meta.url), 'utf8');
const palettes = new Map(Array.from(css.matchAll(/\[data-theme="([^"]+)"\]\s*\{([^}]+)\}/g), ([, theme, body]) => [
  theme, Object.fromEntries(Array.from(body.matchAll(/--([\w-]+):\s*([^;]+);/g), ([, name, value]) => [name, value.trim()]))
]));

// Each pair names the actual color tokens for a foreground and its adjacent background.
const groups = [
  { name: 'Text', min: 4.5, pairs: [
    'ink/page', 'ink/panel', 'ink/surface', 'ink/notice',
    'muted/page', 'muted/panel', 'muted/surface', 'muted/notice',
    'ink/accent-soft', 'accent/accent-soft', 'accent/page', 'accent/panel', 'accent/surface',
    'warn/warn-soft', 'warn/surface',
    'board-text/board', 'board-muted/board', 'board-text/board-gate', 'board-high-ink/board-high'
  ] },
  { name: 'Button text', min: 4.5, pairs: [
    'on-primary/primary', 'ink/panel', 'ink/surface', 'muted/panel', 'muted/surface',
    'board-text/board-gate', 'board-gate/board-text', 'board-high/board-high-ink'
  ] },
  { name: 'Large text', min: 3, pairs: ['ink/page', 'ink/panel'] },
  { name: 'UI boundaries', min: 3, pairs: [
    'edge/page', 'edge/panel', 'edge/surface', 'edge/accent-soft',
    'primary/page', 'primary/panel', 'accent/surface',
    'focus/page', 'focus/panel', 'focus/surface',
    'board-edge/board', 'board-edge/board-grid', 'board-edge/board-gate',
    'board-high/board', 'board-high/board-grid', 'board-high/board-gate',
    'board-text/board-gate', 'board-high-ink/board-high',
    'board-low/board', 'board-low/board-grid', 'board-unknown/board', 'board-unknown/board-grid'
  ] }
];

function luminance(color) {
  if (!/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(color)) throw new Error('Expected opaque hex, got ' + color);
  const hex = color.length === 4 ? color.slice(1).replace(/./g, digit => digit.repeat(2)) : color.slice(1);
  const [r, g, b] = hex.match(/../g).map(pair => {
    const channel = parseInt(pair, 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a, b) {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

const report = {};
let failures = 0;
for (const theme of themes) {
  if (!palettes.has(theme)) throw new Error('Missing palette for ' + theme);
  const palette = palettes.get(theme);
  const minima = {};
  for (const { name, min, pairs } of groups) {
    let lowest = Infinity;
    for (const pair of pairs) {
      const [foreground, background] = pair.split('/');
      const ratio = contrast(luminance(palette[foreground]), luminance(palette[background]));
      lowest = Math.min(lowest, ratio);
      if (ratio < min) {
        failures++;
        console.error(`${theme} ${name} ${pair}: ${ratio.toFixed(3)}:1 < ${min}:1`);
      }
    }
    minima[name] = lowest.toFixed(2) + ':1';
  }
  report[theme] = minima;
}

const checks = themes.length * groups.reduce((count, { pairs }) => count + pairs.length, 0);
console.log('WCAG contrast | lowest ratios by theme');
console.table(report);
console.log(`${checks} checks | ${failures} failures`);
if (failures) process.exitCode = 1;
