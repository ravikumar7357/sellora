// never merged: does a new address get lost while the Advertising code is still coming? old way (signed in, then the address), new way (first page open, then the address)
const { start, sleep } = require('./frontend/tests/sellora-ads-harness.js');
(async () => {
  const H = await start(); const { ev, Hm, send, until, MODE } = H;
  MODE.store = { 'perms/tester@example.com': { admin: false, tabs: ['trends', 'st', 'ppcn'], brands: ['SP'] } };
  const load = async () => { await H.fresh(); await send('Page.navigate', { url: H.BASE + '/#trends' }); await H.signedIn(); };
  await load(); await until(`!document.getElementById('paneTrends').classList.contains('hide')`, 30000);
  // the suspected order, made by hand: the address changes, and the page that waited for its code is opened before the browser says so
  await Hm(`location.hash = '#camp'; showTab('trends'); 1`); await sleep(1500);
  console.log('PROBE by hand:', await Hm(`[TAB_NOW, location.hash, document.getElementById('paneCamp').classList.contains('hide')].join(' ')`));
  await send('Emulation.setCPUThrottlingRate', { rate: 6 });
  for (const how of [process.env.HOW]) {
    let lost = 0; const seen = [];
    for (let i = 0; i < 20; i++) {
      await load();
      if (how === 'new') await until(`!document.getElementById('paneTrends').classList.contains('hide')`, 30000);
      else await sleep(i * 20);
      if (how === 'helper') { try { await H.open('camp', 1); } catch (e) { lost++; } continue; }
      await ev(`location.hash = '#camp'`);
      try { await until(`!document.getElementById('paneCamp').classList.contains('hide')`, 6000); } catch (e) { lost++; seen.push(await Hm(`[TAB_NOW, location.hash, adsCodeState().st].join(' ')`)); }
    }
    console.log('PROBE', how, 'lost', lost, 'of 20', seen.join(' | '));
  }
  H.stop(); process.exit(0);
})().catch(e => { console.log('PROBE threw', e.stack); process.exit(1); });
