module.exports = api => {
  const isProd = api.env('production');
  return {
    presets: ['module:@react-native/babel-preset'],
    plugins: [
      '@babel/plugin-transform-export-namespace-from', // zod v4
      ['module-resolver', { root: ['.'], alias: { '@': './src' }, extensions: ['.ts', '.tsx', '.js', '.json'] }],
      // Belt and braces: src/ has no console calls (lint), and release bundles strip any from deps.
      ...(isProd ? [['transform-remove-console', { exclude: ['error'] }]] : []),
      // Must be last.
      'react-native-worklets/plugin',
    ],
  };
};
