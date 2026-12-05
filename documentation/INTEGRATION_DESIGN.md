# Integration design

```mermaid
flowchart LR
  Sandbox -->|Timestamp and HMAC| Webhook["Webhook intake"]
  Webhook --> Events["Integration events"]
  Portal -->|Base64| API
  API -->|SHA-256 and bytes| Evidence["Claim evidence"]
  API --> Queue["Transactional outbox"]
  Queue --> Worker
  Worker --> Redis["Local notification marker"]
```

Payment and identity outcomes are synthetic. The timestamp acceptance window is five minutes. Dedicated webhook IDs prevent replay from creating a second event. Payment webhook intake is separate from finance-owned payouts. Uploads use a 5 MB limit, signature checks for PDF/PNG/JPEG, SHA-256 integrity, and authorization at download. Worker jobs use SKIP LOCKED, exponential backoff and a three-attempt ceiling.

