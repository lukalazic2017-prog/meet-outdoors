const { defineConfig, devices } = require('@playwright/test');
module.exports = defineConfig({
 testDir: './tests', timeout: 45000, expect: { timeout: 20000 },
 workers: 2, retries: 1, forbidOnly: true,
 reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }], ['json', { outputFile: 'test-results/results.json' }]],
 use: { baseURL: 'https://www.meetoutdoors.app', screenshot: 'only-on-failure', trace: 'retain-on-failure' },
 projects: [{name:'desktop',use:{...devices['Desktop Chrome']}},{name:'mobile',use:{...devices['Pixel 7']}}]
});
