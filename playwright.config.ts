import { defineConfig } from '@playwright/test'

const apps = [
  { workspace: 'web', port: 4173 },
  { workspace: 'portal', port: 4174 },
]

export default defineConfig({
  testDir: './scripts/e2e',
  workers: 1,
  use: {
    trace: 'retain-on-failure',
    serviceWorkers: 'block',
  },
  webServer: apps.map(({ workspace, port }) => ({
    command: `npm run preview --workspace ${workspace} -- --host 127.0.0.1 --port ${port} --strictPort`,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: false,
  })),
})
