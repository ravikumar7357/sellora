/* ================= CORE · SAVE (AND READ) ERRORS IN PLAIN WORDS (16 Dec 2026) =================
 * Screens: every screen that saves to, or reads from, Sellora's database. What a failed save or read tells the person.
 * The database answers a refused save with a code such as "permission-denied" (the ERP data layer gives a refused save
 * that same code), and screens showed it as it was: "Not saved: permission-denied." A message that already ended in a
 * full stop got a second one from the screen ("… not saved.."). Every such error now goes through:
 *   saveErrWhy(e)    the reason a save failed, in plain words: starts small, no full stop at the end, to go inside a
 *                    sentence: `Not saved: ${saveErrWhy(e)}.` or 'the shared copy could not be written (' + saveErrWhy(e) + ').'
 *   saveErrWords(e)  the same as one whole sentence, ending in one full stop: "You don't have permission to save this."
 *   readErrWhy(e)    the reason a read failed, the same way: 'The tasks could not be read (' + readErrWhy(e) + ').'
 * A code the database uses is always put in words; any other message (our own are words already) is shown as it is,
 * without its last full stop and without the ERP data layer's "ERP data 400:" in front.
 * Function declarations, so every file of the one module can use them; tests load this file as it is.
 *
 * A SHARED LIST IS SAVED ONLY ONCE IT WAS READ (23 Dec 2026). Some lists are kept as one document that is written whole, so a
 * save puts back everything this page holds. When the read had failed, the page held an empty list, and the next save wiped
 * everybody's entries (500 became 1). The screens that keep such a list now say so:
 *   listRead(id)        the list was read: its entries are here, or the database answered that there is none yet (a new,
 *                       really empty list can be saved)
 *   listWasRead(id)     true once listRead(id) was called on this page
 *   listMustBeRead(id)  first line of the save: throws, in words for the screen, when the list was never read */
function dbErrWhy(e, save) {
  const obj = !!e && typeof e === 'object';
  let msg = String((obj ? e.message : e) || '').trim();
  let code = String((obj && e.code) || '').trim().toLowerCase().replace(/^[a-z]+\//, '');
  if (!code && /^[a-z]+(-[a-z]+)+$/.test(msg)) { code = msg; msg = ''; }   // a bare code, thrown or passed as text
  const erp = /^ERP (?:data|server)(?: (\d{3}))?:\s*/i.exec(msg);
  if (erp) { msg = msg.slice(erp[0].length).trim(); if (erp[1] === '503' && !code) code = 'unavailable'; }
  const OTHER = 'something went wrong — try again, or tell your Sellora admin if it keeps failing';
  if (code === 'permission-denied' || /missing or insufficient permissions|permission denied/i.test(msg)) return save ? "you don't have permission to save this" : "you don't have permission to see this";
  if (code === 'unauthenticated') return save ? 'you are signed out — sign in again, then save' : 'you are signed out — sign in again';
  if (code === 'unavailable' || code === 'network-request-failed' || /client is offline|failed to fetch|network ?error|networkerror/i.test(msg)) return 'Sellora could not reach the database — check your internet connection and try again';
  if (save && /exceeds the maximum allowed size|too large|too big/i.test(msg)) return 'it is too big to save in one go';
  if (code === 'deadline-exceeded') return 'it took too long — try again';
  if (code === 'resource-exhausted') return save ? 'too many saves at once — wait a minute, then try again' : 'too many reads at once — wait a minute, then try again';
  if (code === 'not-found') return save ? 'it is no longer there — reload the page' : 'it is not there';
  if (save && code === 'already-exists') return 'it is already there — reload the page';
  if (save && (code === 'failed-precondition' || code === 'aborted')) return 'someone else changed it at the same time — reload the page and try again';
  if (save && (code === 'invalid-argument' || code === 'out-of-range')) return 'something in it was not accepted — check it and try again';
  if (code === 'cancelled') return save ? 'saving was stopped — try again' : 'reading was stopped — try again';
  // any other code of the database's own (internal, unknown, data-loss …): never shown as it is
  if (['cancelled', 'unknown', 'invalid-argument', 'deadline-exceeded', 'not-found', 'already-exists', 'resource-exhausted', 'failed-precondition',
    'aborted', 'out-of-range', 'unimplemented', 'internal', 'data-loss'].includes(code)) return OTHER;
  let words = msg.replace(/[\s.]+$/, '');
  // "… — not saved" / "…; nothing was saved" at the end says again what the sentence around it says already
  const cut = words.replace(/\s*[—–,;:-]\s*(?:it was |it is |was |is )?(?:nothing (?:was |is )?saved|not saved)$/i, '');
  if (cut) words = cut;
  return words || OTHER;
}
function saveErrWhy(e) { return dbErrWhy(e, true); }
function readErrWhy(e) { return dbErrWhy(e, false); }
function listRead(id) { (listRead.ids || (listRead.ids = new Set())).add(id); }
function listWasRead(id) { return !!listRead.ids && listRead.ids.has(id); }
function listMustBeRead(id) {
  if (!listWasRead(id)) throw new Error('the saved list did not load, and saving now would wipe what is in it — reload the page and try again');
}
function saveErrWords(e) {
  const why = saveErrWhy(e);
  return why.startsWith("you don't have permission") ? "You don't have permission to save this." : 'Not saved: ' + why + '.';
}
