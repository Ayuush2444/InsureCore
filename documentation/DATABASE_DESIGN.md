# Database design

The SQL migration is the schema of record. The pg driver keeps transaction locks, parameter binding and reporting queries explicit. Currency is stored as numeric(14,2), and PostgreSQL returns numeric values as strings.

```mermaid
erDiagram
 USERS ||--o{ SESSIONS : holds
 USERS ||--o| CUSTOMERS : represents
 PRODUCTS ||--o{ PRODUCT_VERSIONS : publishes
 PRODUCT_VERSIONS ||--o{ QUOTES : rates
 CUSTOMERS ||--o{ QUOTES : requests
 QUOTES ||--o| POLICIES : issues
 POLICIES ||--o{ POLICY_VERSIONS : renews
 POLICY_VERSIONS ||--o{ ENDORSEMENTS : amends
 POLICY_VERSIONS ||--o{ CLAIMS : covers
 CLAIMS ||--o{ CLAIM_EVIDENCE : contains
 CLAIMS ||--o{ CLAIM_ASSESSMENTS : documents
 CLAIMS ||--o{ CLAIM_DECISIONS : records
 CLAIMS ||--o| CLAIM_APPEALS : permits
 CLAIMS ||--o| SETTLEMENTS : funds
 SETTLEMENTS ||--o| PAYMENTS : pays
 POLICY_VERSIONS ||--o| PAYMENTS : charges
 USERS ||--o{ AUDIT_LOGS : generates
```

Row locks serialize claim decisions, policy issuance and renewals. Unique keys enforce claim incident/category identity, one decision per stage, a single settlement per claim, and one payment per settlement. The production-like design should give application users separate migration and runtime grants. The local demo runs under one database login. The append-only audit trigger rejects updates, deletes and truncation through ordinary DML.

