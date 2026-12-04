// The signed-in member's connections, edited from the People tab on /me.
// Each tap updates the screen at once and queues one set_connection call; calls go
// out one at a time, in tap order, and each says what the link should be (not
// "toggle"), so the database ends where the last tap left it. If a call fails, the
// list is reloaded from the database once the queue is empty.
import { applyOps } from './social';
import { supabase } from './supabase';
import { refreshWorld } from './world';

export const links = $state({ pairs: [] as [string, string][], pending: 0, error: '', loaded: false });

let chain: Promise<void> = Promise.resolve();
let failed = false;

export function initConnections(pairs: [string, string][]) {
  if (links.pending) return; // don't clobber taps still on their way
  links.pairs = pairs;
  links.loaded = true;
}

export const isConnected = (a: string, b: string) => links.pairs.some(([x, y]) => (x === a && y === b) || (x === b && y === a));

export function setConnection(me: string, other: string, on: boolean) {
  links.pairs = applyOps(links.pairs, [{ a: me, b: other, on }]);
  links.error = '';
  links.pending++;
  chain = chain
    .then(async () => {
      const { error } = await supabase.rpc('set_connection', { p_other: other, p_on: on });
      if (error) throw error;
    })
    .catch(() => {
      failed = true;
      links.error = "Couldn't save that. Check your connection; your people are shown as they're saved.";
    })
    .finally(async () => {
      links.pending--;
      if (links.pending) return;
      refreshWorld(); // the graph and posters read the new links on their next load
      if (!failed) return;
      failed = false;
      const { data } = await supabase.from('connections').select('a, b');
      if (data && !links.pending) links.pairs = data.map((r) => [r.a, r.b] as [string, string]);
    });
}
