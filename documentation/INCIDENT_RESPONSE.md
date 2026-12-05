# Incident response

| Scenario | Inspect | Recovery decision |
| --- | --- | --- |
| Duplicate settlement | Compare claim, settlement and payment cardinalities and request IDs | Keep first committed payment and review replay response |
| Incorrect premium | Compare recorded quote breakdown and product rule version against FastAPI | Publish a corrected version after review and preserve existing quote history |
| Missing evidence | Inspect attachment metadata and verified state | Request additional evidence and verify before approving |
| Unauthorized access | Review cross-owner denial and download audit records | Revoke affected sessions and recheck claim assignment |
| Failed workflow | Compare state, allowed transition, failed jobs and request ID | Restore the failing dependency before retrying a guarded action |

Record scope, timeline, root cause, transaction outcome, recovery and regression evidence. The administrator incident screen stores a summary and findings in PostgreSQL.

