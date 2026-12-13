const { defineConfig, devices } = require('@playwright/test');
module.exports = defineConfig({
 testDir: './tests', timeout: 45000, expect: { timeout: 20000 },
 workers: 2, retries: 1, forbidOnly: true,
 reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }], ['json', { outputFile: 'test-results/results.json' }]],
 use: { baseURL: process.env.QA_LOCAL==='1'?'http://127.0.0.1:4173':'https://www.meetoutdoors.app', serviceWorkers: 'block', screenshot: 'only-on-failure', trace: 'retain-on-failure' },
 ...(process.env.QA_LOCAL==='1'?{webServer:{command:'node serve-build.cjs',url:'http://127.0.0.1:4173',reuseExistingServer:false,timeout:30000}}:{}),
 projects: [{name:'desktop',use:{...devices['Desktop Chrome']}},{name:'mobile',use:{...devices['Pixel 7']}}]
});
