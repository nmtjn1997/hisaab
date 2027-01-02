// Feature switches. Defaults come from /flags.json (edit and deploy to change for everyone);
// each phone can override any of them in Settings > Features.
export const FLAGS = {
  voice: ['Voice input', 'Mic buttons to speak an expense'],
  voiceHindi: ['Speak in Hindi', 'The mic listens for Hindi and writes it in English letters'],
  voiceQuickStop: ['Quick voice stop', 'Stop listening 2.5s after you finish instead of 3.5s'],
  scan: ['Bill scan', 'Read a bill from a photo, screenshot or PDF'],
  bookings: ['Tickets and stays', 'Read flight, train and bus tickets and hotel bills, and show what is coming up in the group'],
  swipe: ['Swipe rows', 'Swipe an expense to edit or delete it, a person to record a payment'],
  shortForm: ['Short form', 'Keep category, repeat and note folded under More'],
  dupCheck: ['Same expense check', 'Tell you when a friend may have added it already'],
  weights: ['Couples and families', 'Set a person to count as 2 or more in equal splits'],
  fund: ['Trip fund', 'Collect money with one person and see what is left'],
  nextPayer: ['Whose turn to pay', 'Show who owes the group most'],
  liveGroups: ['Live groups', 'Share a link so friends add expenses and stay in sync'],
  upi: ['UPI pay buttons', 'One tap UPI payment links when settling'],
  whatsapp: ['WhatsApp reminders', 'Remind and share buttons'],
  insights: ['Insights', 'Spend charts and the Insights tab'],
  hints: ['Example phrases', 'Tappable examples under the quick add bar'],
  sampleData: ['Sample trip', 'Offer a sample group to explore'],
  splitwiseImport: ['Splitwise import', 'Import a Splitwise CSV export'],
  sheetsExport: ['Google Sheets export', 'Send a group straight to a new sheet in your Google Drive'],
  haptics: ['Vibration', 'Small vibration on taps'],
  telemetry: ['Share anonymous usage stats', 'Screens opened, features used and crash reports. Never names, amounts or bills'],
};
// How Settings groups the switches.
export const FLAG_GROUPS = [
  ['Adding expenses', ['voice', 'voiceHindi', 'voiceQuickStop', 'scan', 'swipe', 'shortForm', 'dupCheck', 'hints']],
  ['Trips and groups', ['bookings', 'weights', 'fund', 'nextPayer', 'insights', 'liveGroups']],
  ['Paying and sharing', ['upi', 'whatsapp', 'sheetsExport', 'splitwiseImport']],
  ['App', ['haptics', 'sampleData', 'telemetry']],
];
// The Simple preset turns these off; Everything turns them back on. Neither touches the usage stats choice.
export const EXTRAS = ['hints', 'insights', 'nextPayer', 'weights', 'fund', 'sheetsExport', 'splitwiseImport', 'sampleData'];
let defaults = Object.fromEntries(Object.keys(FLAGS).map((k) => [k, true]));
/** The first page waits for this, so at most 1.5 s. A later answer counts from the next page on. */
export async function loadFlagDefaults() {
  const load = async () => {
    try {
      const r = await fetch('flags.json', { cache: 'no-cache' });
      if (r.ok) defaults = { ...defaults, ...(await r.json()) };
    } catch {}
  };
  await Promise.race([load(), new Promise((ok) => setTimeout(ok, 1500))]);
}
export const flagDefault = (k) => defaults[k] !== false;
