# Business rules

```mermaid
stateDiagram-v2
  [*] --> READY: standard quote
  [*] --> PENDING: elevated quote
  PENDING --> APPROVED
  PENDING --> REJECTED
  READY --> ISSUED
  APPROVED --> ISSUED
```

The application records the selected version and monetary breakdown when rating. Issuance freezes the product version through the quote reference and creates a one-year term inclusive of the start date. Simulated failures record events and leave the quote available for retry. Renewals are limited to 30 days around expiry and schedule the next term. Endorsements support amendments to the current insured name.

```mermaid
flowchart LR
  quote["Ready or approved quote"] --> lock["Lock and recheck quote"]
  lock --> pay{"Payment simulation"}
  pay -->|Failure| log["Record failure"]
  pay -->|Success| commit["Write policy term, payment, quote state and audit atomically"]
```

