# Claims workflow

```mermaid
stateDiagram-v2
  [*] --> SUBMITTED
  SUBMITTED --> UNDER_REVIEW
  UNDER_REVIEW --> EVIDENCE_REQUIRED
  EVIDENCE_REQUIRED --> UNDER_REVIEW
  UNDER_REVIEW --> ASSESSMENT_PENDING
  ASSESSMENT_PENDING --> EVIDENCE_REQUIRED
  ASSESSMENT_PENDING --> APPROVED
  ASSESSMENT_PENDING --> REJECTED
  REJECTED --> APPEAL_SUBMITTED
  APPEAL_SUBMITTED --> APPEAL_UNDER_REVIEW
  APPEAL_UNDER_REVIEW --> APPEAL_APPROVED
  APPEAL_UNDER_REVIEW --> APPEAL_REJECTED
  APPROVED --> SETTLEMENT_PENDING
  APPEAL_APPROVED --> SETTLEMENT_PENDING
  SETTLEMENT_PENDING --> SETTLED
  SETTLED --> CLOSED
  APPEAL_REJECTED --> CLOSED
```

Approval requires verified evidence and a positive eligible payout. Finance authorizes a settlement after approval. A failed sandbox charge records an integration event and leaves the previous state retryable. The authorization and pay actions share the claim lock with every other state transition.

```mermaid
sequenceDiagram
  participant F as Finance
  participant A as Express
  participant D as PostgreSQL
  F->>A: Authorize claim
  A->>D: Lock claim and insert unique settlement
  F->>A: Pay settlement with idempotency key
  A->>D: Lock claim, mark settlement paid, insert payment, audit
  A-->>F: Settled or stored replay
```

