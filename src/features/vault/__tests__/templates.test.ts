import { detectNetwork, luhnValid, maskIdNumber, deriveSubtitle } from '../templates';

describe('templates', () => {
  it('detects card networks from the number', () => {
    expect(detectNetwork('4111 1111 1111 1111')).toBe('Visa');
    expect(detectNetwork('5555555555554444')).toBe('Mastercard');
    expect(detectNetwork('2221000000000009')).toBe('Mastercard');
    expect(detectNetwork('378282246310005')).toBe('Amex');
    expect(detectNetwork('36227206271667')).toBe('Diners');
    expect(detectNetwork('6521000000000000')).toBe('RuPay');
    expect(detectNetwork('9999')).toBe('');
  });
  it('luhn + masks', () => {
    expect(luhnValid('4111111111111111')).toBe(true);
    expect(maskIdNumber('Aadhaar', '234567890123')).toBe('•••• •••• 0123');
    expect(deriveSubtitle('wifi', 'Home', { security: 'WPA2' })).toBe('WPA2 · tap to copy password');
  });
});
