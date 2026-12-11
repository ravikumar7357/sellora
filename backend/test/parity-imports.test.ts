/* tools/parity.ts inside the backend image: the image carries only tools/parity.ts and backend/src/core/lib/diff.ts
 * (backend/Dockerfile), so parity.ts may import nothing else from backend/src. Its copy of the mirror's lmNamesFrom must
 * give the same names as core's. (GitHub's docker check failed on 11 Dec when parity.ts imported core/jobs/cache-mirror.ts.) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lmNamesFrom as coreNames } from '../src/core/jobs/cache-mirror.ts';
import { lmNamesFrom as parityNames } from '../../tools/parity.ts';

test('parity.ts\'s copy of lmNamesFrom gives the same names as core\'s (the mirror\'s), on 4 sample lmMeta values', () => {
  const samples: unknown[] = [
    {},                                                                                         // empty
    { parts: { listings: { SP: ['lmListings_SP_2_0', 'lmListings_SP_2_1'] }, catalog: { CPC: ['lmCatalog_CPC_1_0'] } } },   // parts only
    { aplus: { SP: { tab: 'lmAplus_SP' }, CPC: { tab: 'lmAplus_CPC' }, X: {} } },               // aplus tabs only
    { parts: { listings: { SP: ['lmListings_SP_1_0'], CPC: ['lmListings_CPC_1_0', 'lmListings_CPC_1_0', 'other'] },
      catalog: { SP: ['lmCatalog_SP_1_0'], CPC: ['lmCatalog_CPC_1_0'] } }, aplus: { SP: { tab: 'lmAplus_SP' } } },          // both brands, a repeated name
  ];
  for (const m of samples) assert.deepEqual(parityNames(m), coreNames(m));
  assert.deepEqual(parityNames(null), coreNames(null));
  assert.deepEqual(parityNames(samples[3]), ['lmListings_SP_1_0', 'lmListings_CPC_1_0', 'lmCatalog_SP_1_0', 'lmCatalog_CPC_1_0',
    'lmAplus_SP', 'lmAplus_Mods_SP', 'lmAplus_CPC', 'lmAplus_Mods_CPC']);
});
