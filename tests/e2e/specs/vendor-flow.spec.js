import { test, expect, request } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const apiUrl = process.env.API_URL;
const mockUrl = process.env.MOCK_URL;
const frontendUrl = process.env.FRONTEND_URL;
const inviteCode = process.env.TEST_INVITE_CODE;
const screenshotDir = process.env.PLAYWRIGHT_SCREENSHOT_DIR || '/results';
const metricsPath = process.env.PLAYWRIGHT_METRICS_PATH || path.join(screenshotDir, 'latency.json');
const samples = [];
let api;
let mock;
let vendor;
let vendorAuth;

// The repeated-prefix range is synthetic test data and never used for real SMS.
const fakePhoneNumber = () => `900000${String(Math.floor(Math.random() * 10_000)).padStart(4, '0')}`;

test.beforeAll(async () => {
  if (!apiUrl || !mockUrl || !frontendUrl || !inviteCode) throw new Error('Playwright service URLs or local test fixture were not configured.');
  api = await request.newContext({ baseURL: apiUrl });
  mock = await request.newContext({ baseURL: mockUrl,
    extraHTTPHeaders: { 'X-Mock-Control-Key': process.env.MOCK_CONTROL_KEY || 'bolpay-local-control-only' } });

  const suffix = Math.random().toString(36).slice(2, 10);
  const phoneNumber = fakePhoneNumber();
  const sendOtp = async () => {
    const response = await api.post('/api/auth/send-otp', { data: { phoneNumber } });
    if (!response.ok()) throw new Error('Test OTP request failed.');
    const body = await response.json();
    if (typeof body.otp !== 'string') throw new Error('Test OTP is unavailable; the runner must enable its local test-only OTP response.');
    return { otpCode: body.otp, challengeId: body.challengeId };
  };

  const registrationProof = await api.post('/api/auth/verify-otp', {
    data: { phoneNumber, ...await sendOtp() },
  });
  if (!registrationProof.ok()) throw new Error('Test OTP verification for vendor registration failed.');
  const proof = await registrationProof.json();
  const register = await api.post('/api/vendor/register', {
      headers: { Authorization: `Bearer ${proof.token}`, 'X-Invite-Code': inviteCode },
    data: {
      phoneNumber,
      upiId: `demo.vendor.${suffix}@examplebank`,
      businessName: `ZZ-TEST-E2E-${suffix}`,
      slug: `e2e-${suffix}`,
      description: 'Automated browser test vendor',
    },
  });
  if (!register.ok()) throw new Error('Test vendor registration failed.');
  vendor = await register.json();

  const loginResponse = await api.post('/api/auth/verify-otp', {
    data: { phoneNumber, ...await sendOtp() },
  });
  if (!loginResponse.ok()) throw new Error('Test vendor login failed.');
  vendorAuth = await loginResponse.json();
});

test.afterAll(async () => {
  await api?.dispose();
  await mock?.dispose();
  if (samples.length > 0) {
    const sorted = [...samples].sort((a, b) => a - b);
    const p95 = sorted[Math.ceil(sorted.length * 0.95) - 1];
    fs.mkdirSync(path.dirname(metricsPath), { recursive: true });
    fs.writeFileSync(metricsPath, JSON.stringify({
      measurement: 'backend webhook controller received timestamp to vendor paid-board DOM update',
      samples_ms: sorted,
      sample_count: sorted.length,
      p95_ms: p95,
    }, null, 2));
  }
});

test('vendor registers and signs in through the UI, with OTP errors and Hindi switching', async ({ page }) => {
  fs.mkdirSync(screenshotDir, { recursive: true });
  const phoneNumber = fakePhoneNumber();
  const businessName = 'ZZ-TEST-UI-Registration';
  const upiId = 'demo.vendor@examplebank';
  const firstSlug = `ui-${Math.random().toString(36).slice(2, 9)}`;
  const screenshot = async (fileName) => {
    await page.screenshot({ path: path.join(screenshotDir, fileName), fullPage: true });
  };
  const hideTestSecrets = async () => page.addStyleTag({ content: '[data-testid="local-otp-demo"] { visibility: hidden !important; } input[autocomplete="one-time-code"], #inviteCode { color: transparent !important; text-shadow: none !important; }' });
  const readLocalOtpForTest = async () => {
    const text = await page.getByTestId('local-otp-demo').textContent();
    const code = text?.match(/\b\d{6}\b/)?.[0];
    if (!code) throw new Error('UI did not display the configured test-only OTP.');
    return code;
  };
  const requestUiOtp = async (phone, buttonName = 'Send code') => {
    await page.getByLabel('Phone number').fill(phone);
    await page.getByRole('button', { name: buttonName }).click();
    return readLocalOtpForTest();
  };
  const logout = async () => {
    await page.getByRole('button', { name: 'Log out' }).click();
    await expect(page).toHaveURL(/\/login$/);
  };

  await page.goto(`${frontendUrl}/register`);
  await page.getByLabel('Phone number').fill(phoneNumber);
  await page.getByLabel('Business name').fill(businessName);
  await page.getByLabel('UPI ID').fill(upiId);
  await page.getByLabel('Invite code').fill(inviteCode);
  await page.getByLabel('Custom link ending (optional)').fill(firstSlug);
  await expect(page.getByLabel('Phone number')).toHaveValue(phoneNumber);
  await expect(page.getByLabel('UPI ID')).toHaveValue(upiId);
  await hideTestSecrets();
  await screenshot('auth-01-registration-details-fake-data.png');
  await page.getByRole('button', { name: 'Send verification code' }).click();
  const registrationOtp = await readLocalOtpForTest();
  await page.getByLabel('One-time code').fill(registrationOtp);
  await page.getByRole('button', { name: 'Verify and create profile' }).click();
  await expect(page).toHaveURL(/\/vendor\/dashboard$/);
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible();
  await logout();

  await page.goto(`${frontendUrl}/register`);
  const duplicatePhone = fakePhoneNumber();
  await page.getByLabel('Business name').fill('ZZ-TEST-Duplicate-Link');
  await page.getByLabel('UPI ID').fill('demo.duplicate@examplebank');
  await page.getByLabel('Invite code').fill(inviteCode);
  await page.getByLabel('Custom link ending (optional)').fill(firstSlug);
  const duplicateOtp = await requestUiOtp(duplicatePhone, 'Send verification code');
  await page.getByLabel('One-time code').fill(duplicateOtp);
  await page.getByRole('button', { name: 'Verify and create profile' }).click();
  await expect(page.getByRole('alert')).toHaveText('That shop link is already in use. Choose a different link, then request a new code to continue.');
  await expect(page.getByRole('button', { name: 'Send verification code' })).toBeVisible();
  await hideTestSecrets();
  await screenshot('auth-05-duplicate-shop-link.png');

  await page.getByLabel('Custom link ending (optional)').fill(`${firstSlug}-second`);
  const retryOtp = await requestUiOtp(duplicatePhone, 'Send verification code');
  await page.getByLabel('One-time code').fill(retryOtp);
  await page.getByRole('button', { name: 'Verify and create profile' }).click();
  await expect(page).toHaveURL(/\/vendor\/dashboard$/);
  await logout();

  await page.goto(`${frontendUrl}/login`);
  const firstLoginOtp = await requestUiOtp(phoneNumber);
  await page.getByLabel('One-time code').fill(firstLoginOtp);
  await page.getByRole('button', { name: 'Verify code' }).click();
  await expect(page).toHaveURL(/\/vendor\/dashboard$/);
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible();
  await logout();

  await page.goto(`${frontendUrl}/login`);
  const lockoutOtp = await requestUiOtp(phoneNumber);
  const wrongOtp = lockoutOtp === '000000' ? '000001' : '000000';
  await hideTestSecrets();
  await page.getByLabel('One-time code').fill(wrongOtp);
  await page.getByRole('button', { name: 'Verify code' }).click();
  await expect(page.getByRole('alert')).toHaveText('That code could not be verified. Check it and try again.');
  await screenshot('auth-02-wrong-code.png');

  for (let attempt = 1; attempt < 5; attempt++) {
    await page.getByLabel('One-time code').fill(wrongOtp);
    await page.getByRole('button', { name: 'Verify code' }).click();
    await expect(page.getByRole('alert')).toHaveText('That code could not be verified. Check it and try again.');
  }
  await page.getByLabel('One-time code').fill(wrongOtp);
  await page.getByRole('button', { name: 'Verify code' }).click();
  await expect(page.getByRole('alert')).toHaveText('Too many incorrect codes. Request a new code before trying again.');
  await screenshot('auth-03-rate-limited.png');

  await page.getByRole('combobox', { name: 'Language' }).selectOption('hi');
  await expect(page.getByRole('heading', { name: 'फ़ोन की पुष्टि करें' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveText('कई गलत कोड डाले गए। फिर कोशिश करने से पहले नया कोड लें।');
  await screenshot('auth-04-hindi-rate-limit.png');
});

test('scan, pending, verified payment, and abandoned order lifecycle', async ({ page }) => {
  fs.mkdirSync(screenshotDir, { recursive: true });
  const context = page.context();
  const traceBrowserPage = (browserPage) => {
    browserPage.on('pageerror', () => console.error('BROWSER_PAGE_ERROR'));
    browserPage.on('console', (message) => {
      if (message.type() === 'error') console.error('BROWSER_CONSOLE_ERROR');
    });
    browserPage.on('websocket', (socket) => {
      console.error(`BROWSER_WEBSOCKET_OPEN: ${new URL(socket.url()).pathname}`);
      const traceFrame = (direction) => (frame) => {
        let packet = frame.payload;
        if (packet.startsWith('a')) {
          try { packet = JSON.parse(packet.slice(1)).join('\n'); } catch { packet = ''; }
        }
        const commands = ['CONNECTED', 'MESSAGE', 'ERROR', 'CONNECT', 'STOMP', 'SUBSCRIBE'];
        const observed = commands.find((command) => new RegExp(`(?:^|\\n)${command}\\n`).test(packet));
        if (observed === 'ERROR') {
          const message = packet.split('\n').find((line) => line.startsWith('message:'))?.slice('message:'.length).trim();
          const safeMessage = message && /^[A-Za-z ._-]{1,100}$/.test(message) ? message : 'unavailable';
          console.error(`BROWSER_WEBSOCKET_${direction}: ERROR (${safeMessage})`);
        } else if (observed === 'SUBSCRIBE' && direction === 'SENT') {
          const destination = packet.split('\n').find((line) => line.startsWith('destination:'))?.slice('destination:'.length).trim();
          const safeDestination = destination && /^\/topic\/vendor\/[0-9]+$/.test(destination) ? destination : 'unavailable';
          console.error(`BROWSER_WEBSOCKET_SENT: SUBSCRIBE destination=${safeDestination}`);
        } else if (observed) {
          console.error(`BROWSER_WEBSOCKET_${direction}: ${observed}`);
        }
      };
      socket.on('framesent', traceFrame('SENT'));
      socket.on('framereceived', traceFrame('RECEIVED'));
      socket.on('socketerror', () => console.error('BROWSER_WEBSOCKET_SOCKET_ERROR'));
      socket.on('close', () => console.error('BROWSER_WEBSOCKET_CLOSED'));
    });
  };
  traceBrowserPage(page);
  context.on('page', (newPage) => {
    traceBrowserPage(newPage);
  });
  await context.route('http://localhost:5173/**', (route) => route.continue({
    url: route.request().url().replace('http://localhost:5173', frontendUrl),
  }));
  await context.addInitScript(({ auth }) => {
    if (window.location.origin === 'null') return;
    localStorage.setItem('token', auth.token);
    localStorage.setItem('user', JSON.stringify(auth.vendor));
    window.__spokenAnnouncements = [];
    window.__spokenUtterances = [];
    window.__openedCheckoutUrl = null;
    window.open = (url) => {
      window.__openedCheckoutUrl = String(url);
      return null;
    };
    if ('speechSynthesis' in window && window.speechSynthesis) {
      window.speechSynthesis.speak = (utterance) => {
        window.__spokenAnnouncements.push(utterance.text);
        window.__spokenUtterances.push({ text: utterance.text, lang: utterance.lang, rate: utterance.rate, pitch: utterance.pitch });
      };
    }
  }, { auth: vendorAuth });

  const dashboard = page;
  await dashboard.goto(`${frontendUrl}/vendor/dashboard`);
  await expect(dashboard.getByRole('heading', { name: 'BolPay' })).toBeVisible();
  await expect(dashboard.getByRole('heading', { name: 'Serve now' })).toBeVisible();
  await dashboard.screenshot({ path: path.join(screenshotDir, '01-vendor-board-initial.png'), fullPage: true });
  await dashboard.getByRole('button', { name: 'Voice Off' }).click();
  await expect(dashboard.getByRole('button', { name: 'Voice On' })).toHaveAttribute('aria-pressed', 'true');

  await dashboard.goto(`${frontendUrl}/vendor/qr`);
  await expect(dashboard.getByRole('heading', { name: new RegExp(`ZZ-TEST-E2E-${vendor.slug.replace(/^e2e-/, '')}`) })).toBeVisible();
  await expect(dashboard.getByText(vendor.upiId, { exact: false })).toBeVisible();
  await expect(dashboard.locator('canvas')).toBeVisible();
  await dashboard.screenshot({ path: path.join(screenshotDir, '00-vendor-qr-card.png'), fullPage: true });
  await dashboard.goto(`${frontendUrl}/vendor/dashboard`);
  await dashboard.getByRole('button', { name: 'Activity' }).click();
  await expect(dashboard.getByTestId('scan-count')).toHaveText('0');
  await dashboard.getByRole('button', { name: 'Board' }).click();

  const customer = await context.newPage();
  const scanResponsePromise = customer.waitForResponse((response) =>
    response.request().method() === 'POST' && response.url().includes('/api/public/scan/'));
  await customer.goto(`${frontendUrl}/v/${vendor.slug}`);
  const scanResponse = await scanResponsePromise;
  if (!scanResponse.ok()) throw new Error('Public scan tracking request failed.');
  await expect(customer.getByRole('heading', { name: new RegExp(`ZZ-TEST-E2E-${vendor.slug.replace(/^e2e-/, '')}`) })).toBeVisible();
  await customer.screenshot({ path: path.join(screenshotDir, '02-customer-scan.png'), fullPage: true });

  await dashboard.getByRole('button', { name: 'Activity' }).click();
  await expect(dashboard.getByTestId('scan-count')).toHaveText('1', { timeout: 8_000 });
  await expect(dashboard.getByText('Anonymous scans in the last 10 minutes')).toBeVisible();
  await dashboard.screenshot({ path: path.join(screenshotDir, '03-vendor-scanned-counter.png'), fullPage: true });
  await dashboard.getByRole('button', { name: 'Board' }).click();

  await customer.getByLabel('Enter amount').fill('23.50');
  await customer.screenshot({ path: path.join(screenshotDir, '04-customer-amount.png'), fullPage: true });
  const primaryOrderResponse = customer.waitForResponse((response) =>
    response.request().method() === 'POST' && response.url().includes('/api/orders/create'));
  await customer.getByRole('button', { name: 'Pay now' }).click();
  const primaryOrderHttpResponse = await primaryOrderResponse;
  if (!primaryOrderHttpResponse.ok()) throw new Error('Customer order creation failed.');
  const primaryOrder = await primaryOrderHttpResponse.json();
  await expect(customer.getByText('Token', { exact: true })).toBeVisible();
  await expect(customer.getByText('₹23.5')).toBeVisible();
  await customer.addStyleTag({ content: '.token-value { visibility: hidden !important; }' });
  await customer.screenshot({ path: path.join(screenshotDir, '05-customer-token-redacted.png'), fullPage: true });

  const pendingRow = dashboard.getByTestId(`pending-order-${primaryOrder.id}`);
  await expect(pendingRow).toBeVisible({ timeout: 8_000 });
  await expect(pendingRow.getByText('Waiting')).toBeVisible();
  const amberBorder = await pendingRow.evaluate((element) => getComputedStyle(element).borderLeftColor);
  expect(amberBorder).toBe('rgb(122, 69, 0)');
  await dashboard.addStyleTag({ content: '.order-token { visibility: hidden !important; }' });
  await dashboard.screenshot({ path: path.join(screenshotDir, '06-vendor-pending-amber.png'), fullPage: true });

  await customer.getByRole('button', { name: 'Open UPI app' }).click();
  await customer.waitForFunction(() => Boolean(window.__openedCheckoutUrl));
  const checkoutPath = await customer.evaluate(() => new URL(window.__openedCheckoutUrl).pathname);
  if (!checkoutPath.startsWith('/checkout/')) throw new Error('Customer checkout button did not open the mock checkout route.');
  const checkout = await context.newPage();
  await checkout.goto(`${frontendUrl}${checkoutPath}`);
  await expect(checkout.getByText('Simulated Money')).toBeVisible();
  await checkout.screenshot({ path: path.join(screenshotDir, '07-mock-checkout.png'), fullPage: true });
  await checkout.getByText('Demo Controls ▼').click();
  const paidWebhookPromise = checkout.waitForResponse((response) =>
    response.request().method() === 'POST' && response.url().endsWith('/pay'));
  await checkout.getByRole('button', { name: /Pay Successfully/ }).click();
  const paidWebhookResponse = await paidWebhookPromise;
  if (!paidWebhookResponse.ok()) {
    throw new Error('Mock payment webhook was not accepted by the backend.');
  }
  const paidStatusResponse = await api.get(`/api/orders/${primaryOrder.orderCode}/status`, {
    headers: { 'X-Pickup-Key': primaryOrder.customerKey }
  });
  if (!paidStatusResponse.ok() || (await paidStatusResponse.json()).status !== 'PAID') {
    throw new Error('Mock checkout did not result in a server-confirmed paid order.');
  }
  await expect(checkout.getByRole('heading', { name: 'Verified' })).toBeVisible({ timeout: 8_000 });
  await expect(customer.getByRole('heading', { name: 'Verified' })).toBeVisible({ timeout: 8_000 });
  await expect(customer.getByTestId('customer-order-id')).toHaveText(primaryOrder.orderCode);
  await dashboard.waitForFunction((orderId) => Boolean(document.querySelector(`[data-testid="paid-order-${orderId}"]`)),
    primaryOrder.id, { timeout: 8_000 }).catch(async () => {
      const boardResponse = await api.get('/api/vendor/board', {
        headers: { Authorization: `Bearer ${vendorAuth.token}` },
      });
      const board = boardResponse.ok() ? await boardResponse.json() : null;
      const paidCount = Array.isArray(board?.paidOrders) ? board.paidOrders.length : 0;
      throw new Error(`Vendor paid row did not update live; board API returned ${paidCount} recent paid rows.`);
    });
  const paidRow = dashboard.getByTestId(`paid-order-${primaryOrder.id}`);
  await expect(paidRow).toBeVisible();
  await expect(paidRow.locator('.order-state--paid')).toBeVisible();
  const greenBorder = await paidRow.evaluate((element) => getComputedStyle(element).borderLeftColor);
  expect(greenBorder).toBe('rgb(23, 128, 63)');
  await dashboard.addStyleTag({ content: '.order-token { visibility: hidden !important; }' });
  await dashboard.screenshot({ path: path.join(screenshotDir, '08-vendor-paid-green.png'), fullPage: true });
  await customer.addStyleTag({ content: '.token-value, dd.break-all { visibility: hidden !important; }' });
  await customer.screenshot({ path: path.join(screenshotDir, '09-customer-verified.png'), fullPage: true });

  await dashboard.getByLabel('Enter token or order ID').fill(primaryOrder.orderCode);
  await dashboard.getByRole('button', { name: 'Check' }).click();
  await expect(dashboard.getByTestId('quick-check-result').getByText(`Order ID: ${primaryOrder.orderCode}`)).toBeVisible();

  await customer.goto(`${frontendUrl}/o/${primaryOrder.orderCode}`);
  const statusToken = customer.getByTestId('customer-token');
  await expect(statusToken).toBeVisible();
  const statusTokenIsShortQueueCode = await statusToken.evaluate((element) => /^[1-9][0-9]{3}$/.test(element.textContent.trim()));
  expect(statusTokenIsShortQueueCode).toBe(true);
  await customer.screenshot({ path: path.join(screenshotDir, '09b-customer-order-id-and-token.png'), fullPage: true });

  await customer.goto(`${frontendUrl}/v/${vendor.slug}`);
  await customer.getByLabel('Enter amount').fill('19.50');
  const slowOrderResponse = customer.waitForResponse((response) =>
    response.request().method() === 'POST' && response.url().includes('/api/orders/create'));
  await customer.getByRole('button', { name: 'Pay now' }).click();
  const slowOrderHttpResponse = await slowOrderResponse;
  if (!slowOrderHttpResponse.ok()) throw new Error('Slow-payment order creation failed.');
  const slowOrder = await slowOrderHttpResponse.json();
  await expect(dashboard.getByTestId(`pending-order-${slowOrder.id}`)).toBeVisible({ timeout: 8_000 });
  await customer.getByRole('button', { name: 'Open UPI app' }).click();
  await customer.waitForFunction(() => Boolean(window.__openedCheckoutUrl));
  const slowCheckoutPath = await customer.evaluate(() => new URL(window.__openedCheckoutUrl).pathname);
  const slowCheckout = await context.newPage();
  await slowCheckout.goto(`${frontendUrl}${slowCheckoutPath}`);
  await slowCheckout.getByText('Demo Controls ▼').click();
  await slowCheckout.getByRole('button', { name: /Slow Pay/ }).click();
  await expect(customer.getByRole('heading', { name: 'Late payment' })).toBeVisible({ timeout: 12_000 });
  await expect(dashboard.getByTestId(`all-order-${slowOrder.id}`).getByText('Late payment')).toBeVisible({ timeout: 12_000 });
  const slowStatus = await api.get(`/api/orders/${slowOrder.orderCode}/status`, {
    headers: { 'X-Pickup-Key': slowOrder.customerKey }
  });
  if (!slowStatus.ok() || (await slowStatus.json()).status !== 'LATE_PAID') {
    throw new Error('Five-second mock slow payment did not produce the expected server-classified late payment under the five-second test expiry.');
  }

  for (let index = 0; index < 20; index++) {
    const orderResponse = await api.post('/api/orders/create', {
      data: { vendorSlug: vendor.slug, amount: 80 + index },
    });
    if (!orderResponse.ok()) throw new Error(`Test measurement order ${index + 1} could not be created.`);
    const order = await orderResponse.json();
    const webhookResponse = await mock.post('/webhook/send', {
      data: { order_id: order.orderCode, scenario: 'success', order_status: 'PAID', order_amount: order.amount },
    });
    if (!webhookResponse.ok()) throw new Error(`Mock measurement webhook ${index + 1} request failed.`);
    const webhookResult = await webhookResponse.json();
    if (webhookResult.status !== 'webhook sent' || webhookResult.response_code !== 200 || !webhookResult.webhook_received_at_ms) {
      throw new Error(`Mock measurement webhook ${index + 1} was not accepted by the backend.`);
    }
    await dashboard.waitForFunction((orderId) => Boolean(document.querySelector(`[data-testid="paid-order-${orderId}"]`)),
      order.id, { timeout: 8_000 });
    samples.push(Math.max(0, Date.now() - Number(webhookResult.webhook_received_at_ms)));
  }
  const friendlyAnnouncement = await dashboard.evaluate(() => window.__spokenUtterances.find((utterance) => utterance.text.startsWith('Token ')));
  expect(friendlyAnnouncement.lang).toBe('en-IN');
  expect(friendlyAnnouncement.rate).toBeCloseTo(0.94, 2);
  expect(friendlyAnnouncement.pitch).toBeCloseTo(1.04, 2);

  await customer.goto(`${frontendUrl}/v/${vendor.slug}`);
  await expect(customer.getByRole('heading', { name: new RegExp(`ZZ-TEST-E2E-${vendor.slug.replace(/^e2e-/, '')}`) })).toBeVisible();
  await customer.getByLabel('Enter amount').fill('13.50');
  const abandonedOrderResponse = customer.waitForResponse((response) =>
    response.request().method() === 'POST' && response.url().includes('/api/orders/create'));
  await customer.getByRole('button', { name: 'Pay now' }).click();
  const abandonedOrderHttpResponse = await abandonedOrderResponse;
  if (!abandonedOrderHttpResponse.ok()) throw new Error('Abandoned order creation failed.');
  const abandonedOrder = await abandonedOrderHttpResponse.json();
  await expect(customer.getByText('Token', { exact: true })).toBeVisible();
  await dashboard.reload();
  const abandonedPendingRow = dashboard.getByTestId(`pending-order-${abandonedOrder.id}`);
  await expect(abandonedPendingRow).toBeVisible();
  await customer.getByRole('button', { name: 'Open UPI app' }).click();
  await customer.waitForFunction(() => Boolean(window.__openedCheckoutUrl));
  const abandonedCheckoutPath = await customer.evaluate(() => new URL(window.__openedCheckoutUrl).pathname);
  const abandonedCheckout = await context.newPage();
  await abandonedCheckout.goto(`${frontendUrl}${abandonedCheckoutPath}`);
  await abandonedCheckout.getByText('Demo Controls ▼').click();
  let abandonWebhookRequests = 0;
  abandonedCheckout.on('request', (request) => {
    if (request.url().endsWith('/pay')) abandonWebhookRequests += 1;
  });
  await abandonedCheckout.getByRole('button', { name: /Abandon/ }).click();

  await dashboard.getByRole('button', { name: 'History' }).click();
  const expiredRow = dashboard.getByTestId(`all-order-${abandonedOrder.id}`);
  await expect(expiredRow.getByText('Expired')).toBeVisible({ timeout: 12_000 });
  expect(abandonWebhookRequests).toBe(0);
  const redBorder = await expiredRow.evaluate((element) => getComputedStyle(element).borderLeftColor);
  expect(redBorder).toBe('rgb(74, 29, 31)');
  await dashboard.addStyleTag({ content: '.order-token { visibility: hidden !important; }' });
  await dashboard.screenshot({ path: path.join(screenshotDir, '10-vendor-abandoned-red.png'), fullPage: true });
});
