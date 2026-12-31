// Crash texts can quote what was being read. Quoted text, links and long codes (group keys) are
// blanked; short code names ('foo') and file:line places stay, as they are what finds the bug.
export const scrub = (s) => String(s || '')
  .replace(/"[^"\n]*"?(?:\.\.\.)?/g, '"…"')
  .replace(/'([^'\n]*)'/g, (m, a) => (/^[\w$.#-]{1,24}$/.test(a) ? m : "'…'"))
  .replace(/#\/[^\s)]*/g, '#…')
  .replace(/\?[^\s):]+/g, '?…')
  .replace(/\b(?=[\w~-]*\d)[\w~-]{16,}/g, '…');
