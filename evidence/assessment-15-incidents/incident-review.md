# Incident simulation review

| Scenario | Executed check | Observed outcome | Evidence |
| --- | --- | --- | --- |
| Duplicate settlement | Submitted concurrent payout requests with the same key and then a new key | Replay returned the original response, the new key received 409, and the database contained one payment | [API run](../assessment-12-testing/run.log) |
| Incorrect premium | Calculated a published version using the benchmark input and checked the expected Decimal result | The 20,000-call benchmark verified 108.26 with explicit risk, discount and rounding parameters | [Benchmark](../assessment-05-premium-engine/benchmark.json) |
| Missing or unverified evidence | Attempted approval after recording an assessment with unverified evidence | API returned 422, then allowed a single approval after verification | [API test](../../backend/test/api.test.ts) |
| Unauthorized evidence access | Downloaded a synthetic document as an unrelated customer and an unassigned claims officer | Both were denied while the owner and administrator could read the file | [API test](../../backend/test/api.test.ts) |
| Failed workflow dependency | Stopped local Redis during issuance, restored it, and retried a terminal notification job | Policy stayed active, the job failed after three attempts, and a controlled retry delivered it | [Recovery JSON](../assessment-08-integrations/worker-recovery.json) and [worker log](../assessment-08-integrations/worker.log) |

The database transaction decouples issuance and notification delivery. The notification incident used only InsureCore’s Redis service and was recovered before handoff. The other scenarios are automated regressions rather than live service outages.

