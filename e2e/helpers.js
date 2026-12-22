import { test as base, expect } from '@playwright/test';

// Any uncaught exception or console error fails the test.
export const test = base.extend({
  page: async ({ page }, use) => {
    const problems = [];
    page.on('pageerror', (e) => problems.push(`exception: ${e.message}`));
    page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
    // The market data provider is external; an empty answer keeps runs repeatable.
    await page.route('**/api/market-data**', (route) => route.fulfill({ json: {} }));
    await use(page);
    expect(problems).toEqual([]);
  },
});

export { expect };

/** An order and its report, 6.43 ms apart. The symbol and party start with or contain "A" on purpose. */
export const tradeLog = (delimiter = '|') =>
  [
    ['8=FIX.4.4', '9=100', '35=D', '34=1', '49=BANKA', '56=BROKER', '52=20260613-12:00:00.100120', '11=A1', '55=AAPL', '60=20260613-12:00:00.102340', '10=000'],
    ['8=FIX.4.4', '9=100', '35=8', '34=2', '49=BROKER', '56=BANKA', '52=20260613-12:00:00.106550', '11=A1', '55=AAPL', '39=2', '10=000'],
  ]
    .map((fields) => fields.join(delimiter) + delimiter)
    .join('\n');
