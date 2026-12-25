// TEMPORARY, never merged: how often the hidden "More" button of Placement and Dayparting keeps a leftover, on main and on the change.
const path = require('path'); const tree = process.argv[2];
const { start, sleep } = require(path.resolve(tree, 'frontend/tests/sellora-ads-harness.js'));
(async () => { const H = await start(), n = { plc: 0, daypart: 0 }, seen = { plc: 0, daypart: 0 }; let N = 0;
  for (let i = 0; i < 7; i++) { await H.fresh(); await H.send('Page.navigate', { url: H.BASE + '/#trends' }); await H.signedIn(); N++; if (i % 2) await H.send('Emulation.setCPUThrottlingRate', { rate: 3 }); else await H.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    for (const t of ['ppcn', 'yoy', 'st', 'ngram']) await H.open(t);
    for (const [t, p] of [['plc', 'panePlc'], ['daypart', 'paneDaypart']]) { await H.open(t); await sleep(300); const x = await H.ev(`(() => { const b = document.querySelector('#${p} .sx-dmore-btn'); return b ? [b.classList.contains('on'), b.getClientRects().length] : null; })()`); if (x && x[0]) n[t]++; if (x && x[1]) seen[t]++; } }
  console.log(`RESULT ${tree}: of ${N} openings the hidden button kept a leftover on Placement ${n.plc}, Dayparting ${n.daypart}; it was on screen ${seen.plc + seen.daypart} times`); H.stop(); process.exit(0); })().catch(e => { console.log('LOOK stopped', e.stack); process.exit(1); });
