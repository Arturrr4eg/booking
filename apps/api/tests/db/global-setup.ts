import { execSync } from 'node:child_process';
import { getTestDatabaseUrl } from './test-database.js';

/** Один раз перед всеми тестами: создаёт базу, если её нет, и применяет миграции. */
export default function setup() {
  execSync('pnpm exec prisma migrate deploy', {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: getTestDatabaseUrl() },
  });
}
