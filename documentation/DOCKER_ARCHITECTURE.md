# Docker architecture

```mermaid
flowchart TB
  User -->|localhost:12312| frontend
  User -->|localhost:12412| api
  User -->|localhost:12812| analytics
  api --> analytics
  api --> postgres
  worker --> postgres
  worker --> redis
  postgres --> PG[".local-data/postgres"]
  redis --> R[".local-data/redis"]
```

Services join the dedicated insurecore Compose network. Host bindings are limited to loopback. The API readiness probe verifies PostgreSQL and the migration and seed commands must succeed before the service starts. Analytics and portal health probes validate HTTP availability. Evidence files participate in PostgreSQL persistence and backups.

