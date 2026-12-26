import { test, expect, request } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const frontend = process.env.FRONTEND_URL;
const output = process.env.PLAYWRIGHT_SCREENSHOT_DIR || '/results';
test('capture real local order and vendor screens at desktop and mobile sizes', async ({ browser }) => {
  const api = await request.newContext({ baseURL: process.env.API_URL });
  const mock = await request.newContext({ baseURL: process.env.MOCK_URL });
  fs.mkdirSync(output, { recursive: true });
  try {
    for (const [name, viewport] of Object.entries({
      desktop: { width: 1440, height: 1000 }, mobile: { width: 390, height: 844 }
    })) {
      const suffix = Math.random().toString(36).slice(2, 10);
      const phoneNumber = '9' + String(Math.floor(Math.random() * 1e9)).padStart(9, '0');
      const sent = await (await api.post('/api/auth/send-otp', { data: { phoneNumber } })).json();
      const verified = await api.post('/api/auth/verify-otp', { data: {
        phoneNumber, otpCode: sent.otp, challengeId: sent.challengeId
      } });
      expect(verified.ok()).toBeTruthy();
      const proof = await verified.json();
      const registered = await api.post('/api/vendor/register', {
        headers: { Authorization: 'Bearer ' + proof.token, 'X-Invite-Code': process.env.TEST_INVITE_CODE },
        data: { phoneNumber, upiId: 'chai.demo@examplebank', businessName: 'Sharma Chai Stall',
          slug: 'sharma-' + suffix, description: 'Local demonstration stall' }
      });
      expect(registered.ok()).toBeTruthy();
      const vendor = await registered.json();
      const auth = { Authorization: 'Bearer ' + vendor.token };
      const menu = [
        { id: 'chai', name: 'Masala Chai', price: 20, soldOut: false },
        { id: 'samosa', name: 'Samosa', price: 25, soldOut: false },
        { id: 'lassi', name: 'Lassi', price: 40, soldOut: true }
      ];
      expect((await api.put('/api/vendor/menu', { headers: auth, data: menu })).ok()).toBeTruthy();
      const customer = await browser.newContext({ viewport });
      const page = await customer.newPage();
      await page.addInitScript(() => { window.open = () => null; });
      const shot = async (p, title, mask = []) => {
        await p.screenshot({ path: path.join(output, name + '-' + title + '.png'), fullPage: true, mask, maskColor: '#B7AA9A' });
        expect(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
      };
      await page.goto(frontend + '/login');
      await expect(page.getByLabel('Phone number')).toBeVisible();
      await shot(page, 'vendor-login');
      await page.goto(frontend + '/register');
      await expect(page.getByLabel('Business name')).toBeVisible();
      await shot(page, 'vendor-register');
      await page.goto(frontend + '/v/' + vendor.slug);
      await expect(page.getByText('Masala Chai')).toBeVisible();
      await shot(page, 'customer-menu');
      await page.getByRole('combobox', { name: 'Language' }).selectOption('hi');
      await shot(page, 'customer-menu-hindi');
      await page.getByRole('combobox').selectOption('en');
      await page.getByRole('button', { name: 'Add Masala Chai' }).click();
      await page.getByRole('button', { name: 'Add Samosa' }).click();
      const created = page.waitForResponse(r => r.url().endsWith('/api/orders/create') && r.request().method() === 'POST');
      await page.getByRole('button', { name: 'Pay now' }).click();
      const response = await created;
      expect(response.ok()).toBeTruthy();
      const order = await response.json();
      await expect(page.getByText('Waiting for payment')).toBeVisible();
      await shot(page, 'customer-waiting');
      const checkout = await customer.newPage();
      await checkout.goto(frontend + '/checkout/' + order.paymentSessionId);
      await expect(checkout.getByText('Simulated Money')).toBeVisible();
      await shot(checkout, 'mock-checkout');
      expect((await mock.post('/checkout/' + order.paymentSessionId + '/pay', { data: { scenario: 'success' } })).ok()).toBeTruthy();
      await expect(page.getByRole('heading', { name: 'Verified' })).toBeVisible({ timeout: 15000 });
      await shot(page, 'customer-paid', [page.getByText(order.pickupCode, { exact: true })]);
      const staff = await browser.newContext({ viewport });
      await staff.addInitScript(v => {
        localStorage.setItem('token', v.token);
        localStorage.setItem('user', JSON.stringify(v));
      }, vendor);
      const board = await staff.newPage();
      await board.goto(frontend + '/vendor/dashboard');
      const card = board.getByTestId('paid-order-' + order.id);
      await expect(card).toBeVisible();
      await shot(board, 'vendor-serve', [card.getByText(order.pickupCode, { exact: true })]);
      await board.getByRole('combobox', { name: 'Language' }).selectOption('hi');
      await shot(board, 'vendor-serve-hindi', [card.getByText(order.pickupCode, { exact: true })]);
      await board.getByRole('combobox').selectOption('en');
      for (const [button, title] of [['Menu', 'vendor-menu'], ['Cash orders', 'vendor-cash'],
        ['Day summary', 'vendor-summary'], ['Activity', 'vendor-activity'], ['History', 'vendor-history']]) {
        await board.getByRole('button', { name: button, exact: true }).click();
        await expect(board.getByRole('heading', { name: button, exact: true })).toBeVisible();
        await shot(board, title);
      }
      await board.getByRole('link', { name: 'Print QR card' }).click();
      await expect(board.getByRole('heading', { name: 'Sharma Chai Stall' })).toBeVisible();
      await shot(board, 'vendor-qr');
      await board.goto(frontend + '/vendor/fraud-lab');
      await expect(board.getByRole('button', { name: 'Forged webhook' })).toBeVisible();
      await shot(board, 'fraud-lab');
      const makeTestOrder = async () => {
        const r = await api.post('/api/orders/create', { data: { vendorSlug: vendor.slug, menuQuantities: { chai: 1 } } });
        expect(r.ok()).toBeTruthy();
        return r.json();
      };
      let labOrder;
      for (const [label, expected] of [
        ['Fake success display', 'PENDING'], ['Forged webhook', '401'],
        ['Wrong amount', '400'], ['Replay webhook', 'PAID']
      ]) {
        labOrder = await makeTestOrder();
        await board.reload();
        await board.getByRole('combobox').selectOption(labOrder.orderCode);
        await board.getByRole('button', { name: label, exact: true }).click();
        await expect(board.getByRole('status')).toContainText(expected);
      }
      await board.getByRole('button', { name: 'Serve twice', exact: true }).click();
      await expect(board.getByRole('status')).toContainText('409');
      const lateOrder = await makeTestOrder();
      await board.goto(frontend + '/vendor/fraud-lab');
      await board.getByRole('combobox').selectOption(lateOrder.orderCode);
      await board.getByRole('button', { name: 'Late payment', exact: true }).click();
      await expect(board.getByRole('status')).toContainText('LATE_PAID');
      await shot(board, 'fraud-lab-response');
      await board.goto(frontend + '/vendor/dashboard');
      await expect(card).toBeVisible();
      await card.getByLabel('Customer pickup code').fill(order.pickupCode);
      await card.getByRole('button', { name: 'Mark served', exact: true }).click();
      await expect(card).toHaveCount(0);
      await expect(page.getByText('Served', { exact: true })).toBeVisible({ timeout: 15000 });
      await shot(page, 'customer-served');
      await shot(board, 'vendor-served');
      const again = await api.post('/api/vendor/orders/' + order.orderCode + '/serve', {
        headers: auth, data: { pickupCode: order.pickupCode }
      });
      expect(again.ok()).toBeFalsy();
      await customer.close();
      await staff.close();
    }
  } finally { await api.dispose(); await mock.dispose(); }
});
