// The page that sets up "Add to Hisaab", the iPhone shortcut behind inbox.js, for anyone.
import { icon } from './icons.js';

/**
 * Where everybody gets the shortcut: an iCloud link, made on an iPhone with Share, Copy iCloud Link from a copy whose
 * address is still empty. The file a Mac signs is no replacement: iPhones refuse it unless the signer is in their contacts,
 * and it carries marks of the signer's Apple account. Empty: the page shows how to make it by hand.
 */
export const SHORTCUT = '';

const step = (n, title, text, button = '') => `<li class="card sc-step"><span class="sc-n" aria-hidden="true">${n}</span><div><h3>${title}</h3>${text ? `<p>${text}</p>` : ''}${button}</div></li>`;
const more = (title, text) => `<details class="more"><summary>${title}</summary><div class="card small">${text}</div></details>`;

// Made by hand it works on every iPhone: nothing in it is signed by somebody else.
const byHand = () => `<p class="muted small" style="margin:-4px 4px 12px">About 2 minutes. You make it in Apple's own Shortcuts app, so it works on any iPhone.</p><ol class="sc">
      ${step(1, 'Copy your address', "Pictures sent to this address come to your Hisaab and nobody else's. Keep it to yourself.", `<button class="btn block" data-act="copyInbox">${icon('link', 'sm')} Copy my address</button>`)}
      ${step(2, 'Make a new shortcut', 'Open the Shortcuts app and tap +. Tap the name at the top, then Rename, and call it <b>Add to Hisaab</b>.')}
      ${step(3, 'Put it in the Share menu', 'Tap the <b>i</b> at the bottom and switch on <b>Show in Share Sheet</b>. Close it. A line says what it receives: tap it and leave only <b>Images</b> on.')}
      ${step(4, 'Add the picture step', 'Search for <b>Convert Image</b> and add it. Its picture is Shortcut Input, the format is JPEG.')}
      ${step(5, 'Add the sending step', 'Search for <b>Get Contents of URL</b> and add it. Paste your address as the URL. Tap the arrow: Method is <b>POST</b>, Request Body is <b>File</b>, File is <b>Converted Image</b>. Tap Done.')}
      ${step(6, 'Try it', 'In Photos, open one bill or payment screenshot. Tap Share, then Add to Hisaab. If the iPhone asks for permission, tap Always Allow. Then open Hisaab: the picture is being read on the add screen.')}
    </ol>`;

/** One row for Settings. last: when a picture last came this way. */
export const shortcutRow = (last) => `<div class="list"><a class="row" href="#/shortcut">${icon('share')}<div class="main"><div class="t">Add from a screenshot</div><div class="s" style="white-space:normal">${last ? `It works. Last picture ${last}` : 'Share it from Photos, Paytm or any app to Hisaab'}</div></div>${icon('right', 'sm')}</a></div>`;

/**
 * @param iphone this is an iPhone
 * @param tab open in the browser on an iPhone, not from the Home Screen
 * @param push notifications are on
 * @param ok a picture came from the shortcut before
 * @param paste this browser can read a copied picture
 */
export function shortcutHTML({ iphone, tab, push, ok, paste, link = SHORTCUT }) {
  const what = `<section class="hero"><div class="rp-name">Screenshot in, expense out</div><p class="muted" style="margin:8px 0 0">Hisaab reads the amount and the name from the picture. You check it and save.</p>
    <p class="muted" style="margin:8px 0 0">Good for a Paytm or Google Pay payment screen, or a bill photo in your gallery.</p></section>`;
  if (!iphone) return `${what}<div class="note" style="margin-top:14px">${icon('phone', 'sm')}<span><b>These steps are for iPhone only.</b> Open this page on the iPhone to set it up. On Android, install Hisaab from the browser menu, and it is in the Share menu by itself.</span></div>`;
  return `${what}
    ${tab ? `<div class="note" style="margin-top:14px">${icon('phone', 'sm')}<span><b>Is Hisaab on your Home Screen?</b> Do these steps there. That app has its own address, and pictures go to the app whose address you copy.</span></div>` : ''}
    ${paste ? `<h2 class="h2">Works now, nothing to set up</h2>
    <ol class="sc">
      ${step(1, 'Copy the screenshot', 'Just taken: tap its small picture, then Done, then <b>Copy and Delete</b>. In Photos: tap Share, then <b>Copy Photo</b>.')}
      ${step(2, 'Paste it here', 'Tap <b>Paste</b> on the next screen, then the small Paste bubble.', `<a class="btn primary block" href="#/add">${icon('paste', 'sm')} Open Add expense</a>`)}
    </ol>` : ''}
    <h2 class="h2">${ok ? 'In the Share menu: it works' : 'Fewer taps: put Hisaab in the Share menu'}</h2>
    ${link ? `<ol class="sc">
      ${step(1, 'Copy your address', "Pictures sent to this address come to your Hisaab and nobody else's. Keep it to yourself.", `<button class="btn block" data-act="copyInbox">${icon('link', 'sm')} Copy my address</button>`)}
      ${step(2, 'Get the shortcut', 'The Shortcuts app opens and shows “Add to Hisaab”. If a web page opens first, tap Get Shortcut there.', `<a class="btn block" href="${link}" target="_blank" rel="noopener">${icon('download', 'sm')} Get the shortcut</a>`)}
      ${step(3, 'Tap Add Shortcut and paste the address', 'Some iPhones say Set Up Shortcut first. When it asks for your address, touch and hold the empty box, then tap Paste.')}
      ${step(4, 'Try it', 'In Photos, open a bill or a payment screenshot. Tap Share, then Add to Hisaab. If the iPhone asks for permission, tap Always Allow. Then open Hisaab: the picture is being read on the add screen.')}
    </ol>` : byHand()}
    ${push ? '' : `<div class="note" style="margin-top:14px;align-items:center">${icon('bell', 'sm')}<span style="flex:1">With notifications on, a message opens the picture in Hisaab with one tap.</span><a class="btn sm" href="#/settings">Settings</a></div>`}
    <h2 class="h2">If something is not right</h2>
    ${more('It is not in the Share menu', 'Scroll to the end of the Share menu and tap Edit Actions. Find Add to Hisaab and tap the star or the plus next to it. It then stays near the top. It shows only when you share a picture.')}
    ${more('It asks for permission', 'Tap Always Allow, so it does not ask each time. It sends the picture to Hisaab and then shows a message. If you refused by mistake, delete the shortcut and add it again.')}
    ${more('The picture does not arrive', 'The shortcut may have another address. Delete it, then set it up again. Sending needs the internet.')}
    ${more('How to remove it', 'Open the Shortcuts app, touch and hold Add to Hisaab, then tap Delete. Your groups and expenses stay as they are.')}`;
}
