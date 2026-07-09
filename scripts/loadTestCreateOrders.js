/* eslint-disable no-console */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const { randomUUID } = require('crypto');
const jwt = require('jsonwebtoken');
const { computeOrderTotal } = require('../utils/orderValidation');

const fetch = (...args) => import('node-fetch').then(({ default: nodeFetch }) => nodeFetch(...args));

const rawBaseUrl = process.env.LOAD_TEST_BASE_URL || 'http://localhost/api/orders/';
const BASE_URL = rawBaseUrl.endsWith('/') ? rawBaseUrl : `${rawBaseUrl}/`;
const TOTAL_REQUESTS = Number(process.env.LOAD_TEST_TOTAL || 2100);
const CONCURRENCY = Number(process.env.LOAD_TEST_CONCURRENCY || 200);
const DEFAULT_RESTAURANT_ID = '698e06e9dffc240d4b67fa22';
const RESTAURANT_ID = process.env.LOAD_TEST_RESTAURANT_ID || DEFAULT_RESTAURANT_ID;
const AUTH_TOKEN = process.env.LOAD_TEST_AUTH_TOKEN || '';
const LOGIN_USERNAME = process.env.LOAD_TEST_USERNAME || '';
const LOGIN_PASSWORD = process.env.LOAD_TEST_PASSWORD || '';
const USER_LOGIN_PHONE = process.env.LOAD_TEST_USER_PHONE || '';
const USER_LOGIN_PASSWORD = process.env.LOAD_TEST_USER_PASSWORD || '';
const POLL_INTERVAL_MS = Number(process.env.LOAD_TEST_POLL_INTERVAL_MS || 2000);
const POLL_TIMEOUT_MS = Number(process.env.LOAD_TEST_POLL_TIMEOUT_MS || 120000);

function deriveLoginUrl(ordersBaseUrl) {
  const trimmed = ordersBaseUrl.replace(/\/+$/, '');
  if (/\/api\/orders$/i.test(trimmed)) {
    return trimmed.replace(/\/api\/orders$/i, '/api/login');
  }
  return process.env.LOAD_TEST_LOGIN_URL || 'http://localhost/api/login';
}

function deriveUserLoginUrl(ordersBaseUrl) {
  const trimmed = ordersBaseUrl.replace(/\/+$/, '');
  if (/\/api\/orders$/i.test(trimmed)) {
    return trimmed.replace(/\/api\/orders$/i, '/api/users/login');
  }
  return process.env.LOAD_TEST_USER_LOGIN_URL || 'http://localhost/api/users/login';
}

const USER_LOGIN_URL = process.env.LOAD_TEST_USER_LOGIN_URL || deriveUserLoginUrl(BASE_URL);
const LOGIN_URL = process.env.LOAD_TEST_LOGIN_URL || deriveLoginUrl(BASE_URL);
const USER_AUTH_TOKEN = process.env.LOAD_TEST_USER_AUTH_TOKEN || '';
const JWT_SECRET = process.env.LOAD_TEST_JWT_SECRET || process.env.JWT_SECRET || '';
const LOAD_TEST_USER_ID = process.env.LOAD_TEST_USER_ID || '';
const FIXED_PRODUCT_COUNT = Number(process.env.LOAD_TEST_FIXED_PRODUCT_COUNT || 3);
const FIXED_ITEM_QUANTITY = Math.max(1, Number(process.env.LOAD_TEST_ITEM_QUANTITY || 1));

let fixedOrderItems = [];
let fixedOrderTotal = 0;
let restaurantName = 'Load Test Restaurant';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function loadRestaurantMenu() {
  const mongoose = require('mongoose');
  const Restaurant = require('../models/Restaurant');

  await mongoose.connect(process.env.MONGODB_URI);
  const restaurant = await Restaurant.findById(RESTAURANT_ID).select('name menu');
  await mongoose.disconnect();

  if (!restaurant) {
    throw new Error(`Restaurant not found: ${RESTAURANT_ID}`);
  }

  restaurantName = restaurant.name || restaurantName;
  const allProducts = (restaurant.menu || []).flatMap((category) => category.products || []);

  if (allProducts.length === 0) {
    throw new Error(`Restaurant ${RESTAURANT_ID} has no menu products for load test`);
  }

  const selectedProducts = allProducts.slice(
    0,
    Math.min(FIXED_PRODUCT_COUNT, allProducts.length)
  );

  fixedOrderItems = selectedProducts.map((product) => ({
    productName: product.name,
    quantity: FIXED_ITEM_QUANTITY,
    price: product.price,
  }));
  fixedOrderTotal = computeOrderTotal(fixedOrderItems);

  console.log(
    `[load-test] using ${fixedOrderItems.length} fixed products from "${restaurantName}" (total ${fixedOrderTotal} lei per order)`
  );
  fixedOrderItems.forEach((item) => {
    console.log(`[load-test]   - ${item.productName} x${item.quantity} @ ${item.price} lei`);
  });
}

function buildOrderPayload(index) {
  return {
    restaurantId: RESTAURANT_ID,
    restaurantName,
    items: fixedOrderItems,
    totalPrice: fixedOrderTotal,
    clientAddress: `Load test address ${index}`,
  };
}

async function resolveAuthToken() {
  if (AUTH_TOKEN) {
    return AUTH_TOKEN;
  }

  if (!LOGIN_USERNAME || !LOGIN_PASSWORD) {
    return null;
  }

  const response = await fetch(LOGIN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: LOGIN_USERNAME,
      password: LOGIN_PASSWORD,
    }),
  });

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok || !payload?.token) {
    throw new Error(
      `Login failed (${response.status}): ${payload?.message || 'no token in response'}`
    );
  }

  if (
    payload.restaurantId &&
    String(payload.restaurantId) !== String(RESTAURANT_ID)
  ) {
    console.warn(
      `[load-test] login restaurantId (${payload.restaurantId}) differs from LOAD_TEST_RESTAURANT_ID (${RESTAURANT_ID})`
    );
  }

  return payload.token;
}

function signLoadTestUserToken() {
  if (!JWT_SECRET || !LOAD_TEST_USER_ID) {
    return null;
  }

  return jwt.sign(
    { userId: LOAD_TEST_USER_ID },
    JWT_SECRET,
    { expiresIn: '24h' }
  );
}

async function resolveUserAuthToken() {
  if (USER_AUTH_TOKEN) {
    return USER_AUTH_TOKEN;
  }

  const signedToken = signLoadTestUserToken();
  if (signedToken) {
    console.log('[load-test] using locally signed user JWT');
    return signedToken;
  }

  if (!USER_LOGIN_PHONE || !USER_LOGIN_PASSWORD) {
    return null;
  }

  const response = await fetch(USER_LOGIN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      phone: USER_LOGIN_PHONE,
      password: USER_LOGIN_PASSWORD,
    }),
  });

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok || !payload?.token) {
    throw new Error(
      `User login failed (${response.status}): ${payload?.message || 'no token in response'}`
    );
  }

  return payload.token;
}

async function getOrdersCount(authToken) {
  const url = `${BASE_URL}?restaurantId=${encodeURIComponent(RESTAURANT_ID)}&page=1&limit=1`;
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${authToken}`,
    },
  });
  if (!response.ok) {
    throw new Error(`Failed to read orders count: HTTP ${response.status}`);
  }
  const payload = await response.json();
  if (typeof payload?.pagination?.total === 'number') {
    return payload.pagination.total;
  }
  const list = Array.isArray(payload?.data) ? payload.data : [];
  return list.length;
}

async function sendCreateOrder(index, userAuthToken) {
  const idempotencyKey = `load-test-${index}-${randomUUID()}`;

  const startedAt = performance.now();

  const headers = {
    'Content-Type': 'application/json',
    'Idempotency-Key': idempotencyKey,
  };

  if (userAuthToken) {
    headers.Authorization = `Bearer ${userAuthToken}`;
  }

  const response = await fetch(BASE_URL, {
    method: 'POST',
    headers,
    body: JSON.stringify(buildOrderPayload(index)),
  });

  const durationMs = performance.now() - startedAt;

  let json = null;

  try {
    json = await response.json();
  } catch {
    json = null;
  }

  return {
    status: response.status,
    ok: response.ok,
    body: json,
    durationMs,
  };
}

async function runBatches(userAuthToken) {
  const results = [];

  for (let i = 0; i < TOTAL_REQUESTS; i += CONCURRENCY) {
    const currentBatchSize = Math.min(CONCURRENCY, TOTAL_REQUESTS - i);
    const promises = [];

    for (let j = 0; j < currentBatchSize; j += 1) {
      const requestIndex = i + j + 1;
      promises.push(sendCreateOrder(requestIndex, userAuthToken));
    }

    const batchResults = await Promise.allSettled(promises);
    results.push(...batchResults);

    console.log(
      `[load-test] sent ${Math.min(i + currentBatchSize, TOTAL_REQUESTS)}/${TOTAL_REQUESTS} requests`
    );
  }

  return results;
}

function summarizeResponses(results) {
  const summary = {
    fulfilled: 0,
    rejected: 0,
    accepted202: 0,
    created201: 0,
    duplicateAccepted: 0,
    badRequest400: 0,
    tooMany429: 0,
    serverErrors5xx: 0,
    otherStatus: 0,
    statusSamples: {},
  };

  for (const item of results) {
    if (item.status === 'rejected') {
      summary.rejected += 1;
      continue;
    }

    summary.fulfilled += 1;
    const value = item.value;
    const statusKey = String(value.status);

    if (!summary.statusSamples[statusKey]) {
      summary.statusSamples[statusKey] = [];
    }
    if (summary.statusSamples[statusKey].length < 3) {
      summary.statusSamples[statusKey].push(value.body);
    }

    if (value.status === 202) {
      summary.accepted202 += 1;
      if (value.body?.message === 'Order request already accepted') {
        summary.duplicateAccepted += 1;
      }
    } else if (value.status === 201) {
      summary.created201 += 1;
    } else if (value.status === 400) {
      summary.badRequest400 += 1;
    } else if (value.status === 429) {
      summary.tooMany429 += 1;
    } else if (value.status >= 500) {
      summary.serverErrors5xx += 1;
    } else {
      summary.otherStatus += 1;
    }
  }

  return summary;
}

function calculateLatencyStats(results) {
  const durations = results
    .filter((r) => r.status === 'fulfilled')
    .map((r) => r.value.durationMs)
    .sort((a, b) => a - b);

  if (!durations.length) {
    return null;
  }

  const avg =
    durations.reduce((a, b) => a + b, 0) / durations.length;

  const p95 =
    durations[Math.floor(durations.length * 0.95)];

  const p99 =
    durations[Math.floor(durations.length * 0.99)];

  return {
    minMs: durations[0],
    maxMs: durations[durations.length - 1],
    avgMs: avg.toFixed(2),
    p95Ms: p95.toFixed(2),
    p99Ms: p99.toFixed(2),
  };
}

async function waitForProcessing(authToken, baselineCount, expectedNewOrders) {
  if (expectedNewOrders <= 0) {
    return { done: true, latestCount: baselineCount, waitedMs: 0 };
  }

  const target = baselineCount + expectedNewOrders;
  const startedAt = Date.now();
  let latestCount = baselineCount;

  while (Date.now() - startedAt < POLL_TIMEOUT_MS) {
    await sleep(POLL_INTERVAL_MS);
    latestCount = await getOrdersCount(authToken);
    const processedNew = Math.max(0, latestCount - baselineCount);
    console.log(`[load-test] processed ${processedNew}/${expectedNewOrders} (target total: ${target})`);

    if (latestCount >= target) {
      return {
        done: true,
        latestCount,
        waitedMs: Date.now() - startedAt,
      };
    }
  }

  return {
    done: false,
    latestCount,
    waitedMs: Date.now() - startedAt,
  };
}

async function main() {
  console.log('[load-test] starting create-order load test');
  console.log(
    JSON.stringify(
      {
        BASE_URL,
        TOTAL_REQUESTS,
        CONCURRENCY,
        RESTAURANT_ID,
        FIXED_PRODUCT_COUNT,
        FIXED_ITEM_QUANTITY,
        LOAD_TEST_USER_ID: LOAD_TEST_USER_ID || null,
        LOGIN_URL,
        USER_LOGIN_URL,
        hasAuthToken: Boolean(AUTH_TOKEN),
        hasLoginCredentials: Boolean(LOGIN_USERNAME && LOGIN_PASSWORD),
        hasUserAuthToken: Boolean(USER_AUTH_TOKEN),
        hasSignedUserToken: Boolean(JWT_SECRET && LOAD_TEST_USER_ID),
        hasUserLoginCredentials: Boolean(USER_LOGIN_PHONE && USER_LOGIN_PASSWORD),
        POLL_INTERVAL_MS,
        POLL_TIMEOUT_MS,
      },
      null,
      2
    )
  );

  await loadRestaurantMenu();

  const userAuthToken = await resolveUserAuthToken();
  if (!userAuthToken) {
    throw new Error(
      'POST /orders requires user auth. Set LOAD_TEST_USER_AUTH_TOKEN, LOAD_TEST_USER_ID + JWT_SECRET (or LOAD_TEST_JWT_SECRET), or LOAD_TEST_USER_PHONE + LOAD_TEST_USER_PASSWORD.'
    );
  }

  const authToken = await resolveAuthToken();
  let baselineCount = null;

  if (authToken) {
    baselineCount = await getOrdersCount(authToken);
    console.log(`[load-test] baseline orders count for restaurant: ${baselineCount}`);
  } else {
    console.warn(
      '[load-test] No auth for GET /orders — skipping baseline/poll. Set LOAD_TEST_AUTH_TOKEN or LOAD_TEST_USERNAME + LOAD_TEST_PASSWORD (restaurant account on main API).'
    );
  }

  const results = await runBatches(userAuthToken);
  const responseSummary = summarizeResponses(results);
  const latencyStats = calculateLatencyStats(results);

  console.log('[load-test] response summary:');
  console.log(JSON.stringify(responseSummary, null, 2));
  
  console.log('[load-test] latency statistics:');
  console.log(JSON.stringify(latencyStats, null, 2));

  if (!authToken) {
    console.log('[load-test] done (create-only mode; no order-count verification)');
    return;
  }

  const processingResult = await waitForProcessing(
    authToken,
    baselineCount,
    responseSummary.accepted202 + responseSummary.created201
  );
  const processedNewOrders = Math.max(0, processingResult.latestCount - baselineCount);

  console.log('[load-test] processing summary:');
  console.log(
    JSON.stringify(
      {
        baselineCount,
        latestCount: processingResult.latestCount,
        processedNewOrders,
        expectedFromAccepted202: responseSummary.accepted202 + responseSummary.created201,
        allAcceptedProcessed: processedNewOrders >= responseSummary.accepted202 + responseSummary.created201,
        pollingCompletedBeforeTimeout: processingResult.done,
        waitedMs: processingResult.waitedMs,
      },
      null,
      2
    )
  );
}

main().catch((error) => {
  console.error('[load-test] failed:', error);
  process.exit(1);
});
