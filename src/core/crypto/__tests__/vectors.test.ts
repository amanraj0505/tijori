import { nodeCryptoProvider as p } from '../../../test/nodeCryptoProvider';
import { runCryptoSelfTest } from '../selfTest';

describe('published vectors (Node/noble provider)', () => {
  it('passes every vector in the self-test suite', async () => {
    const results = await runCryptoSelfTest(p);
    const failed = results.filter(r => !r.ok).map(r => r.name);
    expect(failed).toEqual([]);
    expect(results.length).toBeGreaterThanOrEqual(15);
  });
});
