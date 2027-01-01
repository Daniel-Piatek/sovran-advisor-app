// The owner's rule for titles (2026-12-27): Gloock Sovran, the main title of a page at 400; every other title is in Sora (brand guide v4, 1 January 2027),
// never smaller than 20px, no letter-spacing, never bold or italic.
import { test, expect } from './fixtures.js';

const pages = ['/', '/journal', '/timeline', '/inbox', '/people', '/assistant', '/quest', '/reports', '/help', '/settings', '/library'];

test('titles in Gloock Sovran are 20px or more, in one of its two weights, with no letter-spacing', async ({ page, app }) => {
  const note = await app.createNote({ title: 'A short title', body: '# One\n\nWords\n\n## Two\n\nWords\n\n### Three' });
  for (const path of [...pages, `/notes/${note.id}`]) {
    await page.goto(app.url + path);
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => document.fonts.ready);
    const { wrong, main } = await page.evaluate(() => {
      const shown = [...document.querySelectorAll('body *')].filter((el) => el.checkVisibility()
        && ([...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) || el.matches('textarea'))
        && !el.matches('.sidebar-brand-name') // part of the logo, not a title
        && getComputedStyle(el).fontFamily.startsWith('"Gloock Sovran"')).map((el) => {
        const s = getComputedStyle(el);
        return { what: `${el.tagName}.${el.className} "${(el.value ?? el.textContent).trim().slice(0, 30)}"`, size: parseFloat(s.fontSize), weight: s.fontWeight, space: s.letterSpacing, style: s.fontStyle };
      });
      return {
        wrong: shown.filter((t) => t.size < 20 || !['300', '400'].includes(t.weight) || t.space !== 'normal' || t.style !== 'normal'),
        main: shown.filter((t) => t.weight === '400' && !t.what.includes('lib-')).map((t) => t.what),
      };
    });
    expect(wrong, path).toEqual([]);
    expect(main.length, `one main title on ${path}: ${main.join(', ')}`).toBeLessThanOrEqual(1);
  }
});
