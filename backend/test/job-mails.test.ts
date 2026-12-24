/* A MAIL WHEN A JOB FAILS (core/jobs/job-mails.ts, mail-text.ts, core/amazon/slow-down.ts, core/gas/smtp.ts), behind JOB_MAILS. Stand-ins only: a
 * fake sender, and a small mail server on this machine. No real mail, Amazon or Supabase. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server, type Socket } from 'node:net';
import { TLSSocket, createSecureContext } from 'node:tls';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, missingNames, secretValues } from '../src/core/config/env.ts';
import { createServices } from '../src/core/services.ts';
import { MailApp, type MailMessage, type MailTransport } from '../src/core/gas/mail.ts';
import { smtpPort, smtpTransport } from '../src/core/gas/smtp.ts';
import { ScriptCache } from '../src/core/gas/script-cache.ts';
import { JobRunner, MemoryJobRunLog, type JobRun } from '../src/core/jobs/runner.ts';
import { MemoryLeaseStore } from '../src/core/gas/lock.ts';
import { JobMails, mailTestByHand, SLOW_MAX } from '../src/core/jobs/job-mails.ts';
import { alertsGone, JOB_MAILS_AN_HOUR, jobAlert_ } from '../src/core/jobs/alert.ts';
import { mailSafe } from '../src/core/jobs/mail-text.ts';
import { decGaveUp_ } from '../src/modules/ads/timers/dec.ts';
import { ammSave_, matchTick } from '../src/modules/ads/timers/match.ts';
import { nightlyTick } from '../src/modules/ads/timers/nightly.ts';
import { lmCtx } from '../src/modules/listing/timers/lm-core.ts';
import { lmFinishFull_ } from '../src/modules/listing/timers/lm-write.ts';
import { amazonPart, tellSlowDown } from '../src/core/amazon/slow-down.ts';
import { Amazon13, timers13 } from './ads-13-standin.ts';

const T0 = Date.parse('2026-12-24T13:30:00Z');     // 19:00 in India
const HOUR = 3600_000;
const SMTP = { SMTP_HOST: 'mail.standin', SMTP_USER: 'u', SMTP_PASS: 'a-long-mail-password', MAIL_FROM: 'sellora@standin.test', ALERT_TO: 'ops@standin.test' };

function setup(env: Record<string, string> = {}, fail?: () => string | null) {
  let clock = T0;
  const sent: (MailMessage & { from: string })[] = [], logs: { o: Record<string, unknown>; m: string }[] = [];
  const put = (o: object, m: string) => { logs.push({ o: o as Record<string, unknown>, m }); };
  const mailTransport: MailTransport = async m => { const why = fail?.(); if (why) throw new Error(why); sent.push(m); };
  const config = loadConfig({ LOG_LEVEL: 'silent', DATA_PROVIDER: 'memory', ...SMTP, JOB_MAILS: '1', ...env });
  const s = createServices(config, { logger: { info: put, warn: put, error: put } as never, mailTransport, overrides: { scriptCache: new ScriptCache(() => clock) } });
  const mails = new JobMails(s, () => new Date(clock));
  const run = (job: string, status: JobRun['status'], x: Partial<JobRun> = {}) =>
    mails.ended({ job, status, startedAt: new Date(clock - 5000), finishedAt: new Date(clock), ...(status === 'failed' ? { error: 'boom' } : {}), ...x });
  return { s, config, sent, logs, mails, run, later: (ms: number) => { clock += ms; }, subjects: () => sent.map(m => m.subject.replace('New Sellora: ', '')) };
}

test('a job fails: one mail, to ALERT_TO only, with the job, the time in India and what it said', async () => {
  const t = setup();
  assert.equal(await t.run('ent', 'failed', { error: 'Address unavailable: https://x.standin/exec?key=abcdef123456&cache=daily' }), 'sent');
  assert.equal(t.sent.length, 1);
  const m = t.sent[0]!;
  assert.deepEqual([m.to, m.from, m.subject, m.cc, m.bcc, m.htmlBody], ['ops@standin.test', 'sellora@standin.test', 'New Sellora: the job ent failed', undefined, undefined, undefined]);
  assert.match(m.body!, /^The job ent \(reads the campaigns\) failed on 24 Dec 2026, 19:00 India time\.\n\nIt said: Address unavailable: https:\/\/x\.standin\/exec\n/);
  assert.match(m.body!, /at most once in 6 hours\.$/);
});

test('twice in a row: a second mail; after that quiet for six hours; a good run starts the count again', async () => {
  const t = setup();
  const got = [];
  for (let i = 0; i < 5; i++) { got.push(await t.run('cacheMirror', 'failed')); t.later(15 * 60_000); }
  assert.deepEqual(got, ['sent', 'sent', 'quiet', 'quiet', 'quiet']);
  assert.deepEqual(t.subjects(), ['the job cacheMirror failed', 'the job cacheMirror failed twice in a row']);
  t.later(6 * HOUR);
  assert.equal(await t.run('cacheMirror', 'failed'), 'sent');
  assert.equal(t.subjects().at(-1), 'the job cacheMirror failed 6 times in a row');
  assert.equal(await t.run('cacheMirror', 'ok'), undefined);
  assert.equal(await t.run('cacheMirror', 'failed'), 'sent', 'the first failure after a good run (the last such mail is over six hours old)');
  assert.equal(t.subjects().at(-1), 'the job cacheMirror failed');
  // fail, good, fail, good …: one mail in six hours, and never "in a row"
  const u = setup();
  for (let i = 0; i < 6; i++) { await u.run('lm', 'failed'); u.later(5 * 60_000); await u.run('lm', 'ok'); u.later(5 * 60_000); }
  assert.deepEqual(u.subjects(), ['the job lm failed']);
});

test('two jobs count apart; a skipped run counts for nothing; kept_old is a good run', async () => {
  const t = setup();
  await t.run('ent', 'failed'); await t.run('dec', 'failed');
  assert.deepEqual(t.subjects(), ['the job ent failed', 'the job dec failed']);
  assert.equal(await t.run('ent', 'skipped'), undefined);
  await t.run('ent', 'failed');
  assert.equal(t.subjects().at(-1), 'the job ent failed twice in a row', 'the skipped run in between does not end the row');
  await t.run('dec', 'kept_old'); await t.run('dec', 'failed');
  assert.equal(t.sent.length, 3, 'dec\'s row was ended by the good run, and its first mail is not six hours old');
});

test('a run that ended well but gave up on a part of its work says which', async () => {
  const t = setup();
  assert.equal(await t.run('dec', 'ok', { failedParts: ['CPC stRecent 2026-12-01…2026-12-23 (try 3): Amazon could not build it: INTERNAL {"code":"x"}'] }), 'sent');
  assert.equal(t.subjects()[0], 'the job dec could not finish everything');
  assert.match(t.sent[0]!.body!, /gave up on one part\. The pages keep the last good figures of each\.\n\n- CPC stRecent 2026-12-01…2026-12-23 \(try 3\): Amazon could not build it: INTERNAL \(its whole answer is in the server's log\)\n/);
  // what the ads timers put there (dec, windows and budgets alike): only once the pass is over, only what was given up
  const jobs = [{ b: 'SP', k: 'stRecent', s: '2026-12-01', e: '2026-12-23', st: 'done', t: 1 }, { b: 'CPC', k: 'stRecent', s: '2026-12-01', e: '2026-12-23', st: 'gave', t: 3, m: 'no answer' }];
  assert.deepEqual(decGaveUp_({ phase: 'done', jobs }), { failedParts: ['CPC stRecent 2026-12-01…2026-12-23 (try 3): no answer'] });
  assert.deepEqual([decGaveUp_({ phase: 'running', jobs }), decGaveUp_({ phase: 'done', jobs: jobs.slice(0, 1) }), decGaveUp_({ phase: 'done' })], [{}, {}, {}]);
  await t.run('windows', 'ok', { failedParts: Array.from({ length: 15 }, (_x, i) => 'part ' + i) });
  assert.match(t.sent[1]!.body!, /gave up on 15 parts[\s\S]*- part 11\n- and 3 more\n/);
});

test('a database that is down makes every job fail: at most ' + JOB_MAILS_AN_HOUR + ' mails in the hour, the rest is told in the next one', async () => {
  const t = setup();
  const got = [];
  for (let i = 0; i < 15; i++) got.push(await t.run('job' + i, 'failed'));
  assert.deepEqual([got.filter(x => x === 'sent').length, got.filter(x => x === 'full').length, t.sent.length], [10, 5, 10]);
  assert.ok(t.logs.some(l => l.m === 'job mail left out: enough went out this hour'));
  t.later(HOUR);
  assert.equal(await t.run('job14', 'failed'), 'sent');
});

test('the switch: JOB_MAILS=1 sends the mails about jobs only, every other mail stays off; 0 (the default) sends nothing; MAIL_OUT=1 sends both', async () => {
  const on = setup();
  await on.run('ent', 'failed');
  await jobAlert_({ config: on.config, mail: on.s.jobMail, scriptCache: on.s.scriptCache, session: on.s.session }, 'AmazonMatch', 'x');
  await on.s.mail.sendEmail('someone@standin.test', 'approval', 'text');
  assert.deepEqual(on.sent.map(m => m.to), ['ops@standin.test', 'ops@standin.test']);
  assert.ok(on.logs.some(l => l.m === 'mail not sent (MAIL_OUT=0)'));
  assert.equal(loadConfig({ LOG_LEVEL: 'silent' }).JOB_MAILS, '0');
  const off = setup({ JOB_MAILS: '' });
  await off.run('ent', 'failed');
  assert.equal(off.sent.length, 0);
  const all = setup({ JOB_MAILS: '0', MAIL_OUT: '1' });
  await all.run('ent', 'failed');
  await all.s.mail.sendEmail('someone@standin.test', 'approval', 'text');
  assert.equal(all.sent.length, 2);
  // /health lists the mail settings that are missing once a switch asks for them
  const names = (env: Record<string, string>) => missingNames(loadConfig({ LOG_LEVEL: 'silent', ...env }))['mail (only when MAIL_OUT or JOB_MAILS is 1)'];
  assert.deepEqual(names({ JOB_MAILS: '1', SMTP_HOST: 'h' }), ['SMTP_USER', 'SMTP_PASS', 'MAIL_FROM']);
  assert.equal(names({}), undefined);
});

test('a mail that cannot go: one line in the log, no word of the login, and it is tried again at the next failure', async () => {
  let why: string | null = 'Invalid login: 535 a-long-mail-password refused';
  const t = setup({}, () => why);
  assert.equal(await t.run('ent', 'failed'), null);
  const l = t.logs.find(x => x.m === 'job mail could not be sent')!;
  assert.equal(l.o.error, 'Invalid login: 535 [hidden] refused');
  why = null;
  await t.run('ent', 'ok');
  assert.equal(await t.run('ent', 'failed'), 'sent', 'at once: the one that failed does not count as sent');
});

test('the runner tells a run that ended, ok or failed, never a skipped one; a mail that hangs or throws never reaches the job', async () => {
  const log = new MemoryJobRunLog(), leases = new MemoryLeaseStore();
  const r = new JobRunner({ log, leases }), heard: [string, string, unknown][] = [];
  r.ended = run => { heard.push([run.job, run.status, run.failedParts]); return new Promise(() => undefined); };       // never answers
  assert.equal((await r.runJob('a', async () => ({ rows: 1, failedParts: ['p'] }))).status, 'ok');
  assert.equal((await r.runJob('b', async () => { throw new Error('boom'); })).status, 'failed');
  await leases.tryLock('job:c', 60_000);
  assert.equal((await r.runJob('c', async () => ({}))).status, 'skipped');
  assert.deepEqual(heard, [['a', 'ok', ['p']], ['b', 'failed', undefined]]);
  assert.ok(!JSON.stringify([...log.runs.values()]).includes('failedParts'), 'job_runs keeps its columns as they are');
  r.ended = () => { throw new Error('mail broke'); };
  assert.equal((await r.runJob('d', async () => ({}))).status, 'ok');
  r.ended = async () => { throw new Error('mail broke later'); };
  assert.equal((await r.runJob('e', async () => ({}))).status, 'ok');
  assert.equal(r.isRunning('e'), false);
});

test('Amazon says "slow down" more than ' + SLOW_MAX + ' times in an hour: one mail, which says where', async () => {
  const t = setup();
  for (let i = 0; i < SLOW_MAX; i++) { assert.equal(await t.mails.slowDown(i % 3 ? 'Amazon Ads: reporting' : 'Seller Central: listings'), undefined); t.later(60_000); }
  assert.equal(await t.mails.slowDown('Amazon Ads: reporting'), 'sent');
  assert.equal(t.subjects()[0], 'Amazon said "slow down" 11 times in an hour');
  assert.match(t.sent[0]!.body!, /11 times between 24 Dec 2026, 19:00 India time and 24 Dec 2026, 19:10 India time\.\n\n- Amazon Ads: reporting: 7\n- Seller Central: listings: 4\n/);
  assert.equal(await t.mails.slowDown('Amazon Ads: reporting'), 'quiet');
  // spread out: ten in any one hour is never too many
  const u = setup();
  for (let i = 0; i < 40; i++) { assert.equal(await u.mails.slowDown('Seller Central: orders'), undefined); u.later(HOUR / SLOW_MAX); }
});

test('the count sits on the fetch: only Amazon\'s 429 counts, named by the first word of the path, and the answer goes on as it came', async () => {
  const heard: string[] = [];
  let status = 429;
  const f = tellSlowDown(async () => new Response('body', { status }), p => { heard.push(p); });
  const r = await f('https://sellingpartnerapi-na.amazon.com/listings/2021-08-01/items/A1SELLER/SKU-1?x=1', {});
  assert.deepEqual([r.status, await r.text()], [429, 'body']);
  for (const u of ['https://advertising-api.amazon.com/reporting/reports/abc', 'https://api.amazon.com/auth/o2/token', 'https://shop.myshopify.com/admin', 'https://erp.standin/erp-sync', 'https://evil-advertising-api.amazon.com.standin/x']) await f(u, {});
  assert.deepEqual(heard, ['Seller Central: listings', 'Amazon Ads: reporting', 'Amazon sign-in']);
  status = 200;
  await f('https://advertising-api.amazon.com/v2/profiles', {});
  assert.equal(heard.length, 3);
  assert.equal(amazonPart('https://advertising-api-eu.amazon.com/123456789012'), 'Amazon Ads: other', 'a number in the path is never named');
  assert.equal(amazonPart('not an address'), '');
  const bad = tellSlowDown(async () => new Response('', { status: 429 }), () => { throw new Error('count broke'); });
  assert.equal((await bad('https://api.amazon.com/x', {})).status, 429);
});

test('what a mail may say: no key, token, address, order number or raw answer', () => {
  const hide = secretValues(loadConfig({ LOG_LEVEL: 'silent', API_KEY: 'open sesame/1', SP_CLIENT_SECRET: 'tiny', SMTP_PASS: 'a-long-mail-password' }));
  assert.deepEqual(hide, ['open sesame/1', 'a-long-mail-password']);
  const is = (raw: string, out: string) => assert.equal(mailSafe(raw, hide), out);
  const CUT = ' (its whole answer is in the server\'s log)';
  is('SP-API 403 on /orders/v0/orders :: {"errors":[{"message":"Jane Doe, 5 Main St"}]}', 'SP-API 403 on /orders/v0/orders' + CUT);
  is('LWA token failed: {"error":"invalid_client","error_description":"x"}', 'LWA token failed' + CUT);
  is('Ads API 500 on /x :: {\n  "code": "INTERNAL",\n  "who": "Jane"\n}\nnext line', 'Ads API 500 on /x' + CUT + '\nnext line');
  is('answer <!doctype html><p>Jane</p>', 'answer' + CUT);
  is('said open sesame/1 and open%20sesame%2F1', 'said [hidden] and [hidden]');
  is('GET https://a.standin/exec?key=1&idToken=2 failed', 'GET https://a.standin/exec failed');
  is('getShipments: SP-API 429 on /fba/inbound/v0/shipments?MarketplaceId=A&NextToken=abc :: You exceeded your quota', 'getShipments: SP-API 429 on /fba/inbound/v0/shipments :: You exceeded your quota');
  is('Authorization: Bearer abc.def', 'Authorization: [hidden]');
  is('refresh_token=Atzr|IwEB client_secret: "zzz"', 'refresh_token=[hidden] client_secret: [hidden]');
  is('buyer jane.doe@mail.standin, order 113-1234567-7654321, phone +1 206 555 0100 22, id 1234567890', 'buyer [hidden], order [hidden], phone [hidden], id [hidden]');
  is('key amzn1.application-oa2-client.0123456789abcdef', 'key [hidden]');
  is('dec: SP stRecent 2026-12-01…2026-12-23 (try 3): not ready after 6 h', 'dec: SP stRecent 2026-12-01…2026-12-23 (try 3): not ready after 6 h');
  assert.equal(mailSafe('x'.repeat(2000), [], 100).length, 100);
  assert.equal(mailSafe(undefined), '');
});

test('jobAlert_ (the nightly, AmazonMatch, ListingMatch, the ERP copy) goes through the same cleaning', async () => {
  const t = setup();
  await jobAlert_({ config: t.config, mail: t.s.jobMail, scriptCache: t.s.scriptCache, session: t.s.session, hide: secretValues(t.config) }, 'AmazonMatch',
    '1 report(s) could not be collected after 3 tries; the old figures were kept.\nSP biz :: SP-API 400 on /reports :: {"errors":"Jane"}');
  assert.equal(t.sent[0]!.subject, 'New Sellora: job failed: AmazonMatch');
  assert.match(t.sent[0]!.body!, /the old figures were kept\.\nSP biz :: SP-API 400 on \/reports \(its whole answer is in the server's log\)\n/);
});

/* ---------------- by hand: sellora job-runs mail-test ---------------- */

async function byHand(env: Record<string, string>, fail?: () => string | null) {
  const t = setup(env, fail), lines: string[] = [];
  const code = await mailTestByHand(t.s, { out: l => lines.push(l) });
  return { ...t, code, lines };
}

test('mail-test: a made-up job fails twice, two mails, nothing written anywhere; it can be run again at once', async () => {
  const t = await byHand({});
  assert.equal(t.code, 0);
  assert.deepEqual(t.subjects(), ['the job mailTest failed', 'the job mailTest failed twice in a row']);
  assert.match(t.sent[0]!.body!, /^The job mailTest \(a made-up job for this test, no real job failed\) failed on /);
  assert.deepEqual([t.lines[0], t.lines[1], t.lines[2]], ['JOB_MAILS=1  MAIL_OUT=0  addresses: 1', 'mail "the job mailTest failed": handed to the mail service',
    'mail "the job mailTest failed twice in a row": handed to the mail service']);
  assert.equal((t.s.jobLog as MemoryJobRunLog).runs.size, 0, 'no line in job_runs');
  assert.equal(await mailTestByHand(t.s, { out: () => undefined }), 0);
  assert.equal(t.sent.length, 4);
  assert.ok(!t.lines.join('\n').includes('@'), 'no address on the screen');
});

test('mail-test: switched off, a name missing, a mail that cannot go', async () => {
  const off = await byHand({ JOB_MAILS: '0' });
  assert.deepEqual([off.code, off.sent.length, off.lines[0]], [2, 0, 'JOB_MAILS=0  MAIL_OUT=0  addresses: 1']);
  assert.match(off.lines[1]!, /switched off here, so nothing was sent/);
  const no = await byHand({ SMTP_PASS: '', SMTP_HOST: '' });
  assert.deepEqual([no.code, no.lines[1]], [2, 'Not set: SMTP_HOST, SMTP_PASS. Nothing was sent.']);
  const shut = await byHand({}, () => 'Connection timeout');
  assert.equal(shut.code, 1);
  assert.equal(shut.lines[1], 'mail "the job mailTest failed": NOT sent: Connection timeout');
  assert.match(shut.lines[2]!, /may not be allowed to use this SMTP_PORT/);
});

/* ---------------- the real sender, against a mail server on this machine ---------------- */

/** A mail server that says what a test needs: STARTTLS (with the certificate given) or not. Keeps every line it was sent.
 *  silent = it takes the call and says nothing until speak(). */
function mailServer(o: { cert?: { key: string; cert: string }; silent?: boolean } = {}) {
  const got: { tls: boolean; line: string }[] = [], open = new Set<Socket>();
  let silent = !!o.silent;
  const greet = (s: Socket) => { s.write('220 standin\r\n'); talk(s, false); };
  const talk = (sock: Socket, tls: boolean) => {
    let buf = '', data = false;
    const say = (s: string) => sock.write(s + '\r\n');
    const onData = (d: Buffer) => {
      buf += d.toString('utf8');
      for (let i = buf.indexOf('\r\n'); i >= 0; i = buf.indexOf('\r\n')) {
        const line = buf.slice(0, i); buf = buf.slice(i + 2);
        got.push({ tls, line });
        if (data) { if (line === '.') { data = false; say('250 kept'); } continue; }
        const w = line.toUpperCase();
        if (w.startsWith('EHLO')) say(tls ? '250-hi\r\n250 AUTH PLAIN' : o.cert ? '250-hi\r\n250 STARTTLS' : '250-hi\r\n250 AUTH PLAIN');
        else if (w === 'STARTTLS' && o.cert) {
          say('220 go');
          sock.removeListener('data', onData);
          const up = new TLSSocket(sock, { isServer: true, secureContext: createSecureContext(o.cert) });
          up.on('error', () => undefined);
          talk(up, true);
          return;
        } else if (w.startsWith('STARTTLS')) say('502 no');
        else if (w.startsWith('AUTH')) say('235 ok');
        else if (w === 'DATA') { data = true; say('354 go on'); } else if (w === 'QUIT') { say('221 bye'); sock.end(); } else say('250 ok');
      }
    };
    sock.on('data', onData);
  };
  const server: Server = createServer(s => { open.add(s); s.on('error', () => undefined); if (!silent) greet(s); });
  return {
    got,
    speak: () => { silent = false; for (const s of open) greet(s); },
    start: () => new Promise<string>(r => server.listen(0, '127.0.0.1', () => r(String((server.address() as { port: number }).port)))),
    stop: () => new Promise<void>(r => { for (const s of open) s.destroy(); server.close(() => r()); }),
  };
}
/** A certificate for this machine, made now, and its file; null = no openssl here (CI has it). remove() when done. */
function certificate(): { key: string; cert: string; file: string; remove: () => void } | null {
  const dir = mkdtempSync(join(tmpdir(), 'sellora-mail-')), remove = () => rmSync(dir, { recursive: true, force: true });
  const k = join(dir, 'k.pem'), file = join(dir, 'c.pem');
  const r = spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=standin', '-addext', 'subjectAltName=IP:127.0.0.1',
    '-keyout', k, '-out', file], { encoding: 'utf8' });
  if (r.status !== 0) { remove(); return null; }
  return { key: readFileSync(k, 'utf8'), cert: readFileSync(file, 'utf8'), file, remove };
}
/** npm run job-runs -- mail-test, in a process of its own, with these settings only. */
function command(env: Record<string, string>): Promise<{ code: number | null; out: string }> {
  return new Promise(done => {
    const p = spawn(process.execPath, [fileURLToPath(new URL('../src/cli/job-runs.ts', import.meta.url)), 'mail-test'], { env: { PATH: process.env.PATH ?? '', ...env } });
    let out = '';
    for (const s of [p.stdout, p.stderr]) s.on('data', d => { out += String(d); });
    p.on('close', code => done({ code, out }));
  });
}
const cfg = (port: string) => ({ SMTP_HOST: '127.0.0.1', SMTP_PORT: port, SMTP_USER: 'user', SMTP_PASS: 'a-long-mail-password' });
const MSG = { to: 'ops@standin.test', from: 'sellora@standin.test', subject: 'New Sellora: the job ent failed', body: 'It said: boom\n.\nend' };

test('SMTP: the port (587 when not set), a wrong one named, never its value', () => {
  assert.deepEqual([smtpPort(undefined), smtpPort(' 2525 '), smtpPort('465')], [587, 2525, 465]);
  for (const x of ['abc', '0', '70000', '25 25']) assert.throws(() => smtpPort(x), { message: 'Mail cannot be sent: SMTP_PORT is not a port number.' });
});

test('SMTP: a server without TLS never gets the login or the mail', async () => {
  const srv = mailServer(), port = await srv.start();
  try {
    await assert.rejects(smtpTransport(cfg(port), { waitMs: 2000 })(MSG));
    const all = srv.got.map(x => x.line).join('\n');
    assert.ok(!/AUTH|MAIL FROM|boom/i.test(all) && !all.includes(Buffer.from('a-long-mail-password').toString('base64').slice(4, 20)), all);
  } finally { await srv.stop(); }
});

test('SMTP: a server that never answers is given up on', async () => {
  const srv = mailServer({ silent: true }), port = await srv.start(), t = Date.now();
  try {
    await assert.rejects(smtpTransport(cfg(port), { waitMs: 300 })(MSG));
    assert.ok(Date.now() - t < 5000);
  } finally { await srv.stop(); }
});

test('SMTP: a mail goes over TLS, whole, to the one address', async t => {
  const own = certificate();
  if (!own) { t.skip('no openssl on this machine to make a certificate: CI runs this'); return; }
  try {
    const cert = own.cert;
    const srv = mailServer({ cert: own }), port = await srv.start();
    try {
      await assert.rejects(smtpTransport(cfg(port), { waitMs: 2000 })(MSG), 'a certificate nobody vouches for is refused');
      assert.ok(!srv.got.some(x => /^AUTH/i.test(x.line)));
      srv.got.length = 0;
      await smtpTransport(cfg(port), { waitMs: 4000, tls: { ca: cert } })(MSG);
      const tls = srv.got.filter(x => x.tls).map(x => x.line), open = srv.got.filter(x => !x.tls).map(x => x.line);
      assert.deepEqual(open.map(l => l.split(' ')[0]), ['EHLO', 'STARTTLS'], 'nothing else before TLS');
      assert.ok(tls.includes('AUTH PLAIN ' + Buffer.from('\0user\0a-long-mail-password').toString('base64')));
      assert.deepEqual(tls.filter(l => /^RCPT/.test(l)), ['RCPT TO:<ops@standin.test>']);
      for (const l of ['Subject: New Sellora: the job ent failed', 'To: ops@standin.test', 'From: sellora@standin.test', 'It said: boom', '..', 'end']) assert.ok(tls.includes(l), l + '\n' + tls.join('\n'));
      // the whole way, as on the server: the command itself, its settings from the environment, the real sender
      srv.got.length = 0;
      const env = { DATA_PROVIDER: 'memory', ...cfg(port), MAIL_FROM: 'sellora@standin.test', ALERT_TO: 'ops@standin.test, two@standin.test', NODE_EXTRA_CA_CERTS: own.file };
      const on = await command({ ...env, JOB_MAILS: '1' });
      assert.equal(on.code, 0, on.out);
      assert.match(on.out, /^JOB_MAILS=1 {2}MAIL_OUT=0 {2}addresses: 2\nmail "the job mailTest failed": handed to the mail service\nmail "the job mailTest failed twice in a row": handed to the mail service\nNow look in the inbox/);
      assert.deepEqual(srv.got.filter(x => /^(RCPT|Subject)/.test(x.line)).map(x => x.line), ['RCPT TO:<ops@standin.test>', 'RCPT TO:<two@standin.test>', 'Subject: New Sellora: the job mailTest failed',
        'RCPT TO:<ops@standin.test>', 'RCPT TO:<two@standin.test>', 'Subject: New Sellora: the job mailTest failed twice in a row']);
      const off = await command(env);
      assert.deepEqual([off.code, off.out.split('\n')[0]], [2, 'JOB_MAILS=0  MAIL_OUT=0  addresses: 2']);
    } finally { await srv.stop(); }
  } finally { own.remove(); }
});

/* ---------------- no job waits for its mail ---------------- */

/** The nightly (no orders workbook), AmazonMatch and ListingMatch (one brand given up), run by the real runner until each has told of it. */
async function threeGiveUp(send: MailTransport) {
  const t = timers13(new Amazon13(), { orders: null, env: { ALERT_TO: 'ops@standin.test', SMTP_PASS: 'a-long-mail-password' } });
  const mail = t.services.jobMail = new MailApp({ ...cfg('0'), MAIL_FROM: 'sellora@standin.test', MAIL_OUT: '1' }, t.log as never, send);
  const d = t.deps(false), x = lmCtx(d);
  await ammSave_(d, { day: '2026-12-08', phase: 'run', jobs: [{ b: 'CPC', k: 'biz', s: '2026-10-07', e: '2026-12-06', st: 'gave', t: 3, m: 'no answer' }] });
  const run = { startedAt: '2026-12-08 05:00', startMs: d.now(), B: { SP: { ph: 'done' }, CPC: { ph: 'gave' } } };
  const ended = [
    await t.services.runner.runJob('nightly', () => nightlyTick(d)),
    await t.services.runner.runJob('match', () => matchTick(d)),
    await t.services.runner.runJob('lm', async () => { await lmFinishFull_(x, { run }); return {}; }),
  ].map(r => r.status);
  return { mail, ended, refused: () => t.logs.filter(l => l.msg === 'jobAlert_ could not send') };
}
const SUBJECTS = ['Pricing-API nightly orders scan (daily)', 'Pricing-API nightly orders scan (weekly)', 'AmazonMatch', 'ListingMatch'].map(j => 'Subject: New Sellora: job failed: ' + j);

test('a slow mail server holds up no job: the jobs are over before it says a word, and the mails still arrive when it does', async t => {
  const own = certificate();
  if (!own) { t.skip('no openssl on this machine to make a certificate: CI runs this'); return; }
  const srv = mailServer({ cert: own, silent: true }), port = await srv.start();
  try {
    const r = await threeGiveUp(smtpTransport(cfg(port), { waitMs: 10_000, tls: { ca: own.cert } }));
    assert.deepEqual([r.ended, r.mail.sentCount.sent, srv.got.length], [['ok', 'ok', 'ok'], 0, 0]);
    srv.speak();
    const said: string[] = [];
    await alertsGone(l => said.push(l));                    // what a run by hand does before its process ends
    assert.deepEqual(srv.got.map(l => l.line).filter(l => l.startsWith('Subject')).sort(), [...SUBJECTS].sort());
    assert.deepEqual([r.mail.sentCount.sent, r.refused().length], [4, 0]);
    await alertsGone(l => said.push(l));
    assert.equal(said.length, 1, 'nothing left to wait for: nothing said');
  } finally { await srv.stop(); own.remove(); }
});

test('a dead mail server holds up no job: the jobs are over at once, and each mail given up on is one line in the log', async () => {
  const srv = mailServer({ silent: true }), port = await srv.start();
  try {
    const r = await threeGiveUp(smtpTransport(cfg(port), { waitMs: 1500 }));
    assert.deepEqual([r.ended, r.refused().length], [['ok', 'ok', 'ok'], 0], 'over before the first mail is given up on');
    await alertsGone();
    assert.deepEqual([r.mail.sentCount.sent, r.refused().length], [0, 4]);
  } finally { await srv.stop(); }
  // a mail service that refuses: its words go into the log without the login
  const no = await threeGiveUp(async () => { throw new Error('535 a-long-mail-password refused'); });
  await alertsGone();
  assert.deepEqual([no.ended, no.refused().map(l => l.o.error)], [['ok', 'ok', 'ok'], Array(4).fill('535 [hidden] refused')]);
});
