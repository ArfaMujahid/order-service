/**
 * order-service
 * ----------------------------------------------------------------------------
 * Owns ORDER data. Before persisting an order it must confirm the user exists
 * by calling user-service over HTTP — this is the central cross-service rule:
 *
 *   "If a service needs data from another service, it calls that service's API."
 *   "If a service is down, the calling service must handle it gracefully."
 *
 * So we call user-service with a timeout and return 502 (not a crash) if it is
 * unreachable. After a successful create we emit the `order.created` event
 * (logged here; a real deployment would publish to a broker).
 *
 * Contracts:
 *   workspace/shared-contracts/api-specs/order-service.openapi.yaml
 *   workspace/shared-contracts/events/order-created.event.json
 *
 * Built on Node's `http` module + global `fetch` (Node 18+) — zero dependencies.
 */

const http = require("http");

const PORT = process.env.PORT || 8082;

// Where to reach user-service. Overridable so the same image works in any
// environment (locally :8081; behind the gateway/k8s it would be a service DNS name).
const USER_SERVICE_URL = process.env.USER_SERVICE_URL || "http://localhost:8081";

// How long we wait on user-service before giving up. Graceful degradation, not hang.
const USER_SERVICE_TIMEOUT_MS = 2000;

// In-memory order store for the demo.
const orders = new Map();
let nextId = 1;

function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Content-Length": Buffer.byteLength(payload),
  });
  res.end(payload);
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      if (!raw) return resolve(null);
      try {
        resolve(JSON.parse(raw));
      } catch {
        resolve(null);
      }
    });
  });
}

/**
 * Ask user-service whether `userId` exists.
 * Returns: "valid" | "invalid" | "unreachable".
 * We deliberately distinguish "user doesn't exist" (client's fault -> 400) from
 * "couldn't reach the dependency" (our problem -> 502).
 */
async function validateUser(userId) {
  // AbortController enforces the timeout so a slow/dead dependency can't hang us.
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), USER_SERVICE_TIMEOUT_MS);
  try {
    const resp = await fetch(`${USER_SERVICE_URL}/users/${encodeURIComponent(userId)}`, {
      signal: ac.signal,
    });
    if (resp.status === 200) return "valid";
    if (resp.status === 404) return "invalid";
    return "unreachable"; // any other status = treat the dependency as unhealthy
  } catch {
    return "unreachable"; // network error or timeout
  } finally {
    clearTimeout(timer);
  }
}

/** Emit the order.created event per shared-contracts/events/order-created.event.json. */
function emitOrderCreated(order, occurredAt) {
  const event = {
    eventType: "order.created",
    version: 1,
    occurredAt,
    data: {
      orderId: order.id,
      userId: order.userId,
      item: order.item,
      quantity: order.quantity,
    },
  };
  // Demo: log it. Production: publish to the broker here.
  console.log(`[order-service] event emitted: ${JSON.stringify(event)}`);
}

const server = http.createServer(async (req, res) => {
  const { method, url } = req;

  if (method === "GET" && url === "/health") {
    return sendJson(res, 200, { status: "ok", service: "order-service" });
  }

  if (method === "GET" && url === "/orders") {
    return sendJson(res, 200, [...orders.values()]);
  }

  if (method === "POST" && url === "/orders") {
    const body = await readJsonBody(req);
    if (!body || !body.userId || !body.item || !Number.isInteger(body.quantity)) {
      return sendJson(res, 400, {
        error: "userId, item, and integer quantity are required",
      });
    }

    // Cross-service validation BEFORE we persist anything.
    const verdict = await validateUser(body.userId);
    if (verdict === "invalid") {
      return sendJson(res, 400, { error: `unknown userId: ${body.userId}` });
    }
    if (verdict === "unreachable") {
      return sendJson(res, 502, { error: "user-service unavailable, try again later" });
    }

    const order = {
      id: `o_${nextId++}`,
      userId: body.userId,
      item: body.item,
      quantity: body.quantity,
    };
    orders.set(order.id, order);

    // Timestamp is generated at creation time (allowed at runtime in a real process).
    emitOrderCreated(order, new Date().toISOString());

    return sendJson(res, 201, order);
  }

  sendJson(res, 404, { error: "route not found" });
});

server.listen(PORT, () => {
  console.log(`[order-service] listening on http://localhost:${PORT}`);
  console.log(`[order-service] validating users against ${USER_SERVICE_URL}`);
});
