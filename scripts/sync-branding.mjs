import { readFile, writeFile } from 'node:fs/promises';
import { APP_NAME, TAGLINE } from '../js/config.mjs';

const branding = `# ${APP_NAME}\n\n> ${TAGLINE.en}\n\n`;
const header = /^# [^\n]+\n\n> [^\n]+\n\n/;
for (const name of ['README.md', 'llms.txt']) {
  const file = new URL('../' + name, import.meta.url);
  const content = await readFile(file, 'utf8');
  if (!header.test(content)) throw new Error('Missing branding header in ' + name);
  const updated = content.replace(header, () => branding);
  if (updated !== content) await writeFile(file, updated);
}
