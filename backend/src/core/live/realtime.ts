/* HEARING OTHER SERVER PROCESSES. Every change is a row of sellora.live_changes; on insert the database (migration 0003)
 * sends a Postgres NOTIFY 'sellora_changes' AND Supabase Realtime pushes the row to every process subscribed here.
 *
 * Why Realtime and not LISTEN: LISTEN needs a direct Postgres connection — the `pg` package (not installed: no new
 * packages) and the database password. Realtime is part of @supabase/supabase-js (installed), uses the same
 * SUPABASE_URL + SUPABASE_SERVICE_KEY over HTTPS, and Node 24 has WebSocket built in. The NOTIFY is still sent, so a
 * LISTEN client can replace this file later without touching the rest (docs/live-updates.md).
 *
 * Started by index.ts only, with the first open live connection (ChangeHub.listenAcrossProcesses): never in tests, never
 * by the mirror command. Realtime reconnects by itself; a page that missed something catches up with /changes. */
import { changeOfRow, type ChangeHub } from './changes.ts';

/** The part of the Supabase client used here (tests pass a stand-in). */
export interface RealtimeLike {
  channel(name: string): ChannelLike;
  removeChannel(ch: ChannelLike): Promise<unknown>;
}
export interface ChannelLike {
  on(type: 'postgres_changes', filter: { event: 'INSERT'; schema: string; table: string }, cb: (p: { new: Record<string, unknown> }) => void): ChannelLike;
  subscribe(cb?: (status: string, err?: Error) => void): ChannelLike;
}

interface Log { info(o: object, msg: string): void; warn(o: object, msg: string): void }

/** Subscribe to the inserts of sellora.live_changes; answers the function that stops it. */
export function listenAcrossProcesses(rt: RealtimeLike, hub: ChangeHub, log?: Log): () => void {
  let last = '';
  const ch = rt.channel('sellora-live-changes')
    .on('postgres_changes', { event: 'INSERT', schema: 'sellora', table: 'live_changes' }, p => {
      const c = changeOfRow(p.new ?? {});
      if (c) hub.receive(c);
    })
    .subscribe((status, err) => {
      if (status === last) return;
      last = status;
      if (status === 'SUBSCRIBED') log?.info({ via: 'Supabase Realtime' }, 'live updates: hearing other server processes');
      else log?.warn({ status, error: err ? String(err.message).slice(0, 200) : undefined },
        'live updates: not hearing other server processes right now (Realtime retries by itself; pages catch up with /changes)');
    });
  return () => { void rt.removeChannel(ch).catch(() => undefined); };
}
