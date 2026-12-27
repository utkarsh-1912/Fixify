import { test, expect } from './helpers';

test('learns a broker from the sample log and checks an order', async ({ page }) => {
  await page.goto('/twin');
  await page.getByRole('button', { name: 'Load sample' }).click();
  const rules = page.getByRole('region', { name: 'What BROKER-X rejects' });
  await expect(rules.locator('ol > li')).toHaveCount(5);
  await rules.getByRole('button', { name: /not a multiple of 100/ }).click();
  const evidence = page.getByRole('complementary', { name: 'Evidence' });
  await expect(evidence).toContainText('Odd lots not supported');
  await expect(evidence.getByRole('region', { name: 'Fields' })).toContainText('OrderQty');

  await page.getByRole('button', { name: 'Try one' }).click();
  await expect(page.getByText('Will likely be rejected')).toBeVisible();
  const order = page.getByLabel('Order to check');
  await order.fill((await order.inputValue()).replace('38=150', '38=500'));
  await expect(page.getByText('Likely accepted')).toBeVisible();
  await order.fill((await order.inputValue()).replace('55=AAPL', '55=TSLA'));
  await expect(page.getByText('Not sure')).toBeVisible();
  await expect(page.getByRole('button', { name: /Now rejects orders where Symbol \(55\) is VOD/ })).toBeVisible();

  await page.getByRole('button', { name: 'Practise' }).click();
  const talk = page.getByRole('list', { name: 'Conversation' });
  await page.getByRole('button', { name: 'Send to BROKER-X' }).click();
  await expect(talk.locator('> li').first()).toContainText('|39=0|');
  await page.getByRole('button', { name: /^Breaks: OrderQty \(38\) is not a multiple/ }).click();
  await page.getByRole('button', { name: 'Send to BROKER-X' }).click();
  await expect(talk.locator('> li').first()).toContainText('58=Odd lots not supported');
});
