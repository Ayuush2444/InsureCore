# Authentication and authorization

| Role | Scope |
| --- | --- |
| Policyholder | Own quotes, policies, claim evidence, appeals and settlements |
| Agent | Assigned customers and their quotes, policies and endorsements |
| Underwriter | Quotes and pending underwriting decisions |
| Claims officer | Unassigned queue and own assigned cases, including evidence and decisions |
| Finance officer | Settlement authorization, payouts and aggregate claims reporting |
| Administrator | Operations lists, product versions, users, auditing, incidents and officer assignment |

```mermaid
sequenceDiagram
  participant U as Portal
  participant A as API
  participant D as PostgreSQL
  U->>A: Login with email and password
  A->>D: Verify scrypt hash and create session
  A-->>U: Access JWT and random refresh token
  U->>A: Protected request with JWT
  A->>D: Check live session and current user role
  U->>A: Rotate refresh token
  A->>D: Consume session and create replacement atomically
```

A refresh rotation immediately invalidates the previous access token because it references the consumed session ID. Logout and role changes delete live sessions. The portal stores credentials in sessionStorage for this local implementation. HTML served by the frontend should use a strict CSP before use outside the sandbox.

