/**
 * The time of the levels of UAX #9: `bidi-js` alone scans back from
 * each digit, and forward from each first-strong isolate. The time stays linear: the ratio of n
 * and 8n is below 24.
 */
import { describe, expect, it } from 'vitest';
import { isNodeProject } from '../../test/environment';
import { timeRatio } from '../../test/timeRatio';
import { bidiLevels } from './bidi';

describe.runIf(isNodeProject)('the time of hostile text from right to left', () => {
  it('gives the levels of a number and of open isolates in linear time', async () => {
    for (const unit of ['1', '⁨', '1 ', '(']) {
      // eslint-disable-next-line no-await-in-loop -- Each time measure runs alone.
      const ratio = await timeRatio(
        async () => bidiLevels(unit.repeat(12_500), true),
        async () => bidiLevels(unit.repeat(100_000), true),
      );
      expect(ratio).toBeLessThan(24);
    }
  });
});
