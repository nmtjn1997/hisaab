// Pictures sent from an iPhone's Share menu. A home screen web app cannot be in that menu, so the "Add to Hisaab"
// shortcut sends the picture to the server under this phone's own code, and the app picks it up from there.
import * as S from './store.js';

export const BASE = 'https://hisaab-sync.backinstock.workers.dev/in/';
const set = () => S.state.settings;

/** This phone's code, made on first use. */
export async function code() {
  set().inbox ||= [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  await tell();
  return set().inbox;
}
/** The server learns the code, and which phone to wake when a picture arrives. */
async function tell() {
  const endpoint = set().push || '';
  const r = await fetch(`${BASE}${set().inbox}/on`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint }) });
  if (!r.ok) throw new Error('no answer');
  set().inboxPush = endpoint;
  S.save();
}
let busy = false;
/** Moves the oldest waiting picture to where the add screen looks for a shared file. True when there was one. */
export async function collect() {
  if (!set().inbox || busy) return false;
  busy = true;
  try {
    if (set().inboxPush !== (set().push || '')) await tell();
    const r = await fetch(BASE + set().inbox, { cache: 'no-store' });
    if (r.status !== 200) return false;
    const b = await r.blob(), id = r.headers.get('X-File');
    await (await caches.open('hisaab-shared')).put('file', new Response(b, { headers: { 'Content-Type': b.type, 'X-Name': b.type === 'application/pdf' ? 'shared.pdf' : 'shared.jpg' } }));
    set().inboxOk = Date.now(); S.save(); // the shortcut works on this phone
    await fetch(`${BASE}${set().inbox}/${id}`, { method: 'DELETE' }).catch(() => {}); // not deleted: it would come once more, never be lost
    return true;
  } catch { return false; } finally { busy = false; }
}
