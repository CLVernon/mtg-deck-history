// UI tests: components and screens rendered with React Native Testing Library
// through the Expo jest preset. Pure lib/ tests stay in `node --test`.
module.exports = {
  preset: 'jest-expo',
  roots: ['<rootDir>/tests/ui'],
  setupFilesAfterEnv: ['<rootDir>/tests/ui/setup.ts'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/$1',
    '^expo-sqlite$': '<rootDir>/tests/ui/mocks/expo-sqlite.tsx',
  },
};
