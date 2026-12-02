import { isPinShape, isWeakPin } from '../pin';

describe('PIN rules', () => {
  it('shape is exactly 6 digits', () => {
    expect(isPinShape('482915')).toBe(true);
    expect(isPinShape('48291')).toBe(false);
    expect(isPinShape('48291a')).toBe(false);
  });
  it('flags guessable PINs', () => {
    for (const p of ['000000', '999999', '123456', '234567', '890123', '654321', '210987', '121212', '123123', '112233', '147258']) {
      expect(isWeakPin(p)).toBe(true);
    }
    for (const p of ['482915', '730264', '915038']) {
      expect(isWeakPin(p)).toBe(false);
    }
  });
});
