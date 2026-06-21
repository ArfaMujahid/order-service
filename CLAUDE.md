# CLAUDE.md — order-service

> This is a **child** repo, consumed as a git submodule by the `AISLCTesting`
> workspace. Read the workspace-root `CLAUDE.md` for cross-service rules. This
> file covers only what is specific to order-service.

## Responsibility
Owns **order** data. An order must reference a real user, so before persisting
an order this service calls **user-service** `GET /users/{id}` over HTTP to
validate the `userId`. It never reads user-service's storage directly.

## API (source of truth)
`shared-contracts/api-specs/order-service.openapi.yaml` in the workspace.

| Method | Path        | Purpose                                                   |
|--------|-------------|-----------------------------------------------------------|
| GET    | `/health`   | Liveness probe                                            |
| GET    | `/orders`   | List orders                                               |
| POST   | `/orders`   | Create an order (validates `userId` first)                |

Responses: `201` created · `400` unknown user · `502` user-service unreachable.

## Events emitted (source of truth)
`shared-contracts/events/order-created.event.json` — emits `order.created` after
a successful create. (Demo logs it; production would publish to a broker.)

## Run it
```bash
npm start          # node src/index.js  -> http://localhost:8082
# Depends on user-service. Override its location if needed:
USER_SERVICE_URL=http://localhost:8081 npm start
```

## Rules specific to this service
- **Graceful degradation:** if user-service is down, return `502` — never crash,
  never assume the user is valid. (Enforced via a 2s timeout + AbortController.)
- Distinguish "unknown user" (`400`) from "dependency down" (`502`).
- Don't add a DB foreign key to users — validation is over HTTP only.

## Tech
Node 18+ (`http` + global `fetch`), no dependencies. In-memory state. Port `8082`.
