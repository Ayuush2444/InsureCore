# System architecture

```mermaid
flowchart LR
  Browser --> Next["Next.js portal"]
  Browser --> API["Express API"]
  API --> DB[(PostgreSQL)]
  API --> Calc["FastAPI rating and analytics"]
  Worker --> DB
  Worker --> Redis[(Redis notification sandbox)]
```

The browser renders role-specific navigation and sends bearer-authenticated requests to Express. Express validates inputs and owns identity, quotes, policies, claims and audit writes. FastAPI receives only the data required for calculation or aggregated reporting. It performs no authoritative business writes.

```mermaid
sequenceDiagram
  participant B as Browser
  participant E as Express
  participant P as PostgreSQL
  participant F as FastAPI
  B->>E: Request quote
  E->>P: Check session, ownership and current product version
  E->>F: Versioned rating input
  F-->>E: Decimal breakdown
  E->>P: Write quote and audit in transaction
  E-->>B: Return rated quote
```

