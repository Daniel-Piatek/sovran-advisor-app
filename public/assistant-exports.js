import { el, request } from './ui.js';

const settingsUrl = '/api/assistant/downloads';

export function exportsSettings() {
  const status = el('p', { class: 'empty', role: 'status' });
  const control = el('input', { type: 'checkbox', disabled: true });
  const show = ({ enabled, computer }) => {
    control.checked = enabled;
    status.textContent = 'Direct saves go to Downloads on ' + computer + ', the computer running Sovran Advisor.';
  };
  control.addEventListener('change', async () => {
    control.disabled = true;
    try { show(await request('PUT', settingsUrl, { enabled: control.checked })); }
    catch (error) { control.checked = !control.checked; status.textContent = error.message; }
    finally { control.disabled = false; }
  });
  request('GET', settingsUrl).then((settings) => { show(settings); control.disabled = false; })
    .catch(() => { status.textContent = 'Could not load the download setting.'; });
  return el('section', { class: 'settings-part', 'aria-label': 'Sovran Advisor downloads' },
    el('h2', { class: 'settings-title' }, 'Sovran Advisor downloads'),
    el('label', {}, control, ' Save directly to Downloads when I ask'),
    status);
}

export function exportLinks(message, body) {
  if (!message.id || message.state === 'answering') return null;
  const attachments = [];
  const seen = new Set();
  for (const [index, step] of (message.steps ?? []).entries()) {
    if (step.state !== 'done' || !/\.(txt|md|pdf)$/i.test(step.file ?? '') || seen.has(step.file)) continue;
    const name = step.file.split(/[\\/]/).at(-1);
    const href = '/api/assistant/files/' + message.id + '/' + index;
    if (!step.export) {
      // Old replies linked to a local path. Match only a recorded file in this very chat.
      for (const link of body.querySelectorAll('a[href]')) {
        try {
          const url = new URL(link.href);
          const suffix = '/data/assistant/' + message.conversation_id + '/' + step.file.replaceAll('\\', '/');
          if (url.origin === location.origin && decodeURIComponent(url.pathname).endsWith(suffix)) {
            link.href = href;
            link.download = name;
          }
        } catch { /* Leave links with invalid encoding alone. */ }
      }
      seen.add(step.file);
    }
    const result = step.export?.savedAs ? 'Saved to Downloads on ' + step.export.computer + ' as ' + step.export.savedAs + '.'
      : step.export?.saveError;
    attachments.push(el('p', { class: 'chat-files' },
      el('a', { class: 'button button-quiet', href, download: name }, 'Download ' + name),
      ...(result ? [' ', el('span', {}, result)] : [])));
  }
  return attachments.length ? el('div', {}, ...attachments) : null;
}
