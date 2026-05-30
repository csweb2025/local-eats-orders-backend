/* eslint-disable no-console */
const { randomUUID } = require('crypto');

const fetch = (...args) => import('node-fetch').then(({ default: nodeFetch }) => nodeFetch(...args));

const rawBaseUrl = process.env.LOAD_TEST_BASE_URL || 'http://localhost/api/orders/';
const BASE_URL = rawBaseUrl.endsWith('/') ? rawBaseUrl : `${rawBaseUrl}/`;
const TOTAL_REQUESTS = Number(process.env.LOAD_TEST_TOTAL || 1000);
const CONCURRENCY = Number(process.env.LOAD_TEST_CONCURRENCY || 50);
const DEFAULT_RESTAURANT_ID = '698e06e9dffc240d4b67fa22';
const RESTAURANT_ID = process.env.LOAD_TEST_RESTAURANT_ID || DEFAULT_RESTAURANT_ID;
const AUTH_TOKEN = process.env.LOAD_TEST_AUTH_TOKEN || '';
const LOGIN_USERNAME = process.env.LOAD_TEST_USERNAME || '';
const LOGIN_PASSWORD = process.env.LOAD_TEST_PASSWORD || '';
const POLL_INTERVAL_MS = Number(process.env.LOAD_TEST_POLL_INTERVAL_MS || 2000);
const POLL_TIMEOUT_MS = Number(process.env.LOAD_TEST_POLL_TIMEOUT_MS || 120000);

function deriveLoginUrl(ordersBaseUrl) {
  const trimmed = ordersBaseUrl.replace(/\/+$/, '');
  if (/\/api\/orders$/i.test(trimmed)) {
    return trimmed.replace(/\/api\/orders$/i, '/api/login');
  }
  return process.env.LOAD_TEST_LOGIN_URL || 'http://localhost/api/login';
}

const LOGIN_URL = process.env.LOAD_TEST_LOGIN_URL || deriveLoginUrl(BASE_URL);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildOrderPayload(index) {
  return {
    restaurantId: RESTAURANT_ID,
    restaurantName: 'Load Test Restaurant',
    items: [
      {
        productName: 'Pizza Margherita',
        quantity: 1,
        price: 32,
      },
    ],
    totalPrice: 32,
    clientName: `Load Tester ${index}`,
    clientPhone: `0700${String(index).padStart(6, '0')}`,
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

async function getOrdersCount(authToken) {
  const url = `${BASE_URL}?restaurantId=${encodeURIComponent(RESTAURANT_ID)}`;
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${authToken}`,
    },
  });
  if (!response.ok) {
    throw new Error(`Failed to read orders count: HTTP ${response.status}`);
  }
  const payload = await response.json();
  const list = Array.isArray(payload?.data) ? payload.data : [];
  return list.length;
}

async function sendCreateOrder(index) {
  const idempotencyKey = `load-test-${index}-${randomUUID()}`;
  const response = await fetch(BASE_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey,
    },
    body: JSON.stringify(buildOrderPayload(index)),
  });

  let json = null;
  try {
    json = await response.json();
  } catch (error) {
    json = null;
  }

  return {
    status: response.status,
    ok: response.ok,
    body: json,
  };
}

async function runBatches() {
  const results = [];

  for (let i = 0; i < TOTAL_REQUESTS; i += CONCURRENCY) {
    const currentBatchSize = Math.min(CONCURRENCY, TOTAL_REQUESTS - i);
    const promises = [];

    for (let j = 0; j < currentBatchSize; j += 1) {
      const requestIndex = i + j + 1;
      promises.push(sendCreateOrder(requestIndex));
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
        LOGIN_URL,
        hasAuthToken: Boolean(AUTH_TOKEN),
        hasLoginCredentials: Boolean(LOGIN_USERNAME && LOGIN_PASSWORD),
        POLL_INTERVAL_MS,
        POLL_TIMEOUT_MS,
      },
      null,
      2
    )
  );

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

  const results = await runBatches();
  const responseSummary = summarizeResponses(results);

  console.log('[load-test] response summary:');
  console.log(JSON.stringify(responseSummary, null, 2));

  if (!authToken) {
    console.log('[load-test] done (create-only mode; no order-count verification)');
    return;
  }

  const processingResult = await waitForProcessing(
    authToken,
    baselineCount,
    responseSummary.accepted202
  );
  const processedNewOrders = Math.max(0, processingResult.latestCount - baselineCount);

  console.log('[load-test] processing summary:');
  console.log(
    JSON.stringify(
      {
        baselineCount,
        latestCount: processingResult.latestCount,
        processedNewOrders,
        expectedFromAccepted202: responseSummary.accepted202,
        allAcceptedProcessed: processedNewOrders >= responseSummary.accepted202,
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
