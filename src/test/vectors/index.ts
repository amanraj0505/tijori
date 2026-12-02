/**
 * Published test vectors (hex). Shared by Jest (Node provider) and the on-device self-test
 * (quick-crypto provider) so both providers are held to the same answers.
 */

export const ARGON2ID_RFC9106 = {
  // RFC 9106 §5.3
  password: '01'.repeat(32),
  salt: '02'.repeat(16),
  secret: '03'.repeat(8),
  ad: '04'.repeat(12),
  params: { memoryKiB: 32, iterations: 3, parallelism: 4 },
  tag: '0d640df58d78766c08c037a34a8b53c9d01ef0452d75b65eb52520e96b01e659',
};

/**
 * Known-answer test for the exact call shape Tijori uses (no secret/AD, 32-byte tag).
 * Value computed with @noble/hashes and cross-checked by the device self-test.
 */
export const ARGON2ID_TIJORI_KAT = {
  password: '636f727265637420686f727365206261747465727920737461706c65', // "correct horse battery staple"
  salt: '000102030405060708090a0b0c0d0e0f',
  params: { memoryKiB: 1024, iterations: 3, parallelism: 2 },
  tag: 'c6acf874997f47dbbde84359fde02b8a99d29d7ed745e9a5e99a9fdce46e0724',
};

export const AES_GCM_VECTORS = [
  {
    // GCM spec (McGrew & Viega) test case 13 — NIST CAVP-style 256-bit key
    name: 'GCM TC13',
    key: '00'.repeat(32),
    iv: '00'.repeat(12),
    pt: '',
    aad: '',
    ct: '',
    tag: '530f8afbc74536b9a963b4f1c4cb738b',
  },
  {
    name: 'GCM TC14',
    key: '00'.repeat(32),
    iv: '00'.repeat(12),
    pt: '00'.repeat(16),
    aad: '',
    ct: 'cea7403d4d606b6e074ec5d3baf39d18',
    tag: 'd0d1c8a799996bf0265b98b5d48ab919',
  },
  {
    name: 'GCM TC16',
    key: 'feffe9928665731c6d6a8f9467308308feffe9928665731c6d6a8f9467308308',
    iv: 'cafebabefacedbaddecaf888',
    pt:
      'd9313225f88406e5a55909c5aff5269a86a7a9531534f7da2e4c303d8a318a72' +
      '1c3c0c95956809532fcf0e2449a6b525b16aedf5aa0de657ba637b39',
    aad: 'feedfacedeadbeeffeedfacedeadbeefabaddad2',
    ct:
      '522dc1f099567d07f47f37a32a84427d643a8cdcbfe5c0c97598a2bd2555d1aa' +
      '8cb08e48590dbb3da7b08b1056828838c5f61e6393ba7a0abcc9f662',
    tag: '76fc6ece0f4e1768cddf8853bb2d551b',
  },
];

export const HKDF_RFC5869 = [
  {
    name: 'RFC 5869 A.1',
    ikm: '0b'.repeat(22),
    salt: '000102030405060708090a0b0c',
    info: 'f0f1f2f3f4f5f6f7f8f9',
    len: 42,
    okm: '3cb25f25faacd57a90434f64d0362f2a2d2d0a90cf1a5a4c5db02d56ecc4c5bf34007208d5b887185865',
  },
  {
    name: 'RFC 5869 A.3',
    ikm: '0b'.repeat(22),
    salt: '',
    info: '',
    len: 42,
    okm: '8da4e775a563c18f715f802a063c5a31b8a11f5c5ee1879ec3454e5f3c738d2d9d201395faa4b61a96c8',
  },
];

export const SHA256_VECTORS = [
  { msg: '616263', digest: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad' },
  { msg: '', digest: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855' },
];
