// Finding the web addresses in a task's words, so its pop-up (task-modal.js) can show them as links (2027-01-01).
// Nothing else: no page pieces, so a test can load it on its own.

// The web addresses in some words: with http(s)://, with www., or a name like livesovran.com followed by a path.
// A full stop, comma or bracket that ends the sentence is not part of the address.
const ADDRESS = /\b(?:https?:\/\/[^\s<>"]+|www\.[^\s<>"]+|(?:[a-z0-9-]+\.)+[a-z]{2,24}\/[^\s<>"]*)/gi;
export function addressesIn(text) {
  const found = [];
  for (const match of String(text ?? '').matchAll(ADDRESS)) {
    const shown = match[0].replace(/[.,;:!?)\]'"’”]+$/, '');
    if (match.index > 0 && /[@\w/]/.test(text[match.index - 1]) && !/^https?:/i.test(shown)) continue; // part of an email or a longer address
    const href = /^https?:\/\//i.test(shown) ? shown : `https://${shown}`;
    if (!found.some((f) => f.href === href)) found.push({ shown, href });
  }
  return found;
}
