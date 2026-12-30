import { defineConfig, devices } from '@playwright/test';

const projectId = 'demo-udyammitra-release';
const baseURL = 'http://127.0.0.1:3100';

if (process.env.FIREBASE_AUTH_EMULATOR_HOST !== '127.0.0.1:9099'
  || process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8080'
  || process.env.FIREBASE_STORAGE_EMULATOR_HOST !== '127.0.0.1:9199') {
  throw new Error('Use npm run test:browser to start the local Firebase emulators.');
}

export default defineConfig({
  testDir: './tests/browser',
  workers: 1,
  timeout: 180_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL,
    timezoneId: 'Asia/Kolkata',
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    actionTimeout: 20_000,
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run build && npm run start -- --hostname 127.0.0.1 --port 3100',
    url: `${baseURL}/login`,
    timeout: 240_000,
    reuseExistingServer: false,
    env: {
      NEXT_TELEMETRY_DISABLED: '1',
      NEXT_PUBLIC_RELEASE_TEST: '1',
      NEXT_PUBLIC_RECEIPT_UPLOADS_ENABLED: 'true',
      RECEIPT_BACKEND: 'firestore',
      METADATA_SERVER_DETECTION: 'none',
      RAZORPAY_TEST_KEY_ID: 'rzp_test_browser', RAZORPAY_TEST_KEY_SECRET: 'local-fixture-only', RAZORPAY_TEST_WEBHOOK_SECRET: '',
      FIREBASE_ADMIN_SERVICE_ACCOUNT: '', NVIDIA_API_KEY: '',
      NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: `${projectId}.appspot.com`,
      NEXT_PUBLIC_FIREBASE_DATABASE_URL: '',
      NEXT_PUBLIC_FIREBASE_APP_ID: 'demo-app',
      NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: '',
      NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID: '',
      NEXT_PUBLIC_FIREBASE_API_KEY: 'emulator-api-key',
      NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: `${projectId}.firebaseapp.com`,
      NEXT_PUBLIC_FIREBASE_PROJECT_ID: projectId,
      FIREBASE_PROJECT_ID: projectId,
      WORKSPACE_BACKUP_SECRET: 'release-test-workspace-backups-only',
      APP_URL: baseURL,
      SMTP_USER: '', SMTP_PASS: '', EMAIL_USER: '', EMAIL_PASS: '',
    },
  },
});
