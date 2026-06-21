# order-service

Owns order data; validates each order's `userId` against user-service over HTTP.
Independent repo, consumed as a submodule by the
[`AISLCTesting`](https://github.com/arfamujahid12/AISLCTesting) workspace.

```bash
USER_SERVICE_URL=http://localhost:8081 npm start   # -> http://localhost:8082
curl -X POST localhost:8082/orders \
  -H 'content-type: application/json' \
  -d '{"userId":"u_1","item":"Difference Engine","quantity":1}'
```

See [`CLAUDE.md`](./CLAUDE.md) for responsibilities and rules.
