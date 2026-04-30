const isIntegration = process.env.JEST_INTEGRATION === '1';

module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: [isIntegration ? '<rootDir>/src/integration' : '<rootDir>/src'],
  testMatch: isIntegration
    ? ['**/?(*.)+(integration.test).ts']
    : ['**/__tests__/**/*.ts', '**/?(*.)+(spec|test).ts'],
  testPathIgnorePatterns: isIntegration
    ? []
    : ['<rootDir>/src/integration/', '<rootDir>/src/test/'],
  transform: {
    '^.+\\.ts$': 'ts-jest',
  },
};
