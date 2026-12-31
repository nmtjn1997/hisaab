// The listening engine behind the mic: wraps the browser's SpeechRecognition and hides its quirks.
// No DOM here, so tests can drive it with a scripted recogniser.
//   Android Chrome sends each phrase again as a longer final ("petrol", "petrol 100", ...).
//   Engines stop by themselves after a pause and must be restarted without losing words.
//   The last words often arrive after stop().
//   A short network drop ends the session with an error; half a sentence must not count as all of it.

import { fromHindi } from './hindi.js';

const FATAL = { 'not-allowed': 'blocked', 'service-not-allowed': 'blocked', 'audio-capture': 'nomic', network: 'offline', 'language-not-supported': 'unsupported' };
const FILLER = /(^|\s)(?:u+m+|u+h+|h+m+|e+r+m+)(?=[\s,.]|$)[,.]?/gi;
export const tidy = (s) => fromHindi(s).replace(FILLER, '$1').replace(/\s+/g, ' ').trim();
const grows = (longer, shorter) => { const a = longer.toLowerCase(), b = shorter.toLowerCase(); return a === b || a.startsWith(b + ' '); };

/** The most useful of the engine's guesses; its own first choice wins ties. */
function best(res, score) {
  let pick = res[0]?.transcript || '';
  if (!score || res.length < 2) return pick;
  let top = score(tidy(pick));
  for (let i = 1; i < res.length; i++) { const s = score(tidy(res[i].transcript)); if (s > top) { top = s; pick = res[i].transcript; } }
  return pick;
}

/** One clean sentence from a session's result list. Always built from the whole list, never appended to. */
export function joinResults(results, score) {
  let segs = [], pending = false;
  for (let i = 0; i < results.length; i++) {
    const t = tidy(results[i].isFinal ? best(results[i], score) : results[i][0]?.transcript);
    if (!t) continue;
    if (!results[i].isFinal) pending = true;
    if (segs.length && grows(t, segs.join(' '))) segs = [t];
    else if (segs.length && grows(t, segs[segs.length - 1])) segs[segs.length - 1] = t;
    else segs.push(t);
  }
  return { text: segs.join(' '), pending };
}

/**
 * onState: 'listening' once the microphone is really on, 'reconnecting' after a network drop,
 * 'stopping', then 'done' with a reason:
 * ok, blocked, nomic, offline, unsupported or stuck.
 */
export function createVoice({ SR, lang = 'en-IN', score, onState, onText }) {
  let r = null, base = '', live = { text: '', pending: false }, state = 'asking', quick = 0, drops = 0, timer = null;
  const text = () => tidy(base + ' ' + live.text);
  const finish = (reason) => {
    if (state === 'done') return;
    state = 'done';
    clearTimeout(timer);
    const old = r;
    r = null; // events from here on belong to nobody
    try { old?.abort(); } catch {}
    onState('done', reason);
  };
  const on = () => { if (state === 'asking') { clearTimeout(timer); state = 'listening'; onState('listening'); } };
  const open = () => {
    const me = (r = new SR());
    const began = Date.now();
    let heard = false;
    Object.assign(me, { lang, interimResults: true, continuous: true, maxAlternatives: 3 });
    me.onstart = me.onaudiostart = () => { if (r === me) on(); };
    me.onresult = (e) => {
      if (r !== me) return;
      heard = true; quick = drops = 0;
      on();
      live = joinResults(e.results, score);
      onText(text());
    };
    me.onerror = (e) => {
      if (r !== me || !FATAL[e.error]) return;
      // Words are already here and the network went: try again for about three seconds before giving up.
      if (e.error !== 'network' || !text() || state === 'stopping' || ++drops > 3) return finish(FATAL[e.error]);
      base = text(); live = { text: '', pending: false };
      r = null; state = 'asking';
      try { me.abort(); } catch {}
      onState('reconnecting');
      clearTimeout(timer);
      // A restart that never begins must not leave the screen waiting for ever.
      timer = setTimeout(() => { timer = setTimeout(() => finish('offline'), 4000); open(); }, drops * 500);
    };
    me.onend = () => {
      if (r !== me) return;
      base = text(); live = { text: '', pending: false };
      if (state === 'stopping') return finish('ok');
      // An engine that keeps ending at once is broken or taken by another app: back off, then give up.
      if (!heard && Date.now() - began < 400) { if (++quick >= 4) return finish('stuck'); timer = setTimeout(open, quick * 200); } else open();
    };
    try { me.start(); } catch { finish('stuck'); }
  };
  return {
    text,
    start: open,
    /** Finish and keep what was said, giving words still on the way a moment to arrive. */
    stop() {
      if (state === 'done' || state === 'stopping') return;
      if (state === 'asking' || !r) return finish('ok');
      state = 'stopping';
      onState('stopping');
      clearTimeout(timer);
      timer = setTimeout(() => finish('ok'), live.pending ? 1500 : 300);
      try { r.stop(); } catch { finish('ok'); }
    },
    cancel: () => finish('cancel'),
  };
}
