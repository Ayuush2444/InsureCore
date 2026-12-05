# Local integration adapters

Payment outcomes are simulated through policy issuance and claim payout. Signed webhook ingestion records a separate immutable event identity and does not initiate a payout. The API handles synthetic identity outcomes and transactional evidence storage. The worker delivers notification events to a local Redis sandbox. The system sends no external messages.

The reset inbox is intentionally restricted to the local database operator. Retrieve the current token from the newest `reset-inbox` event for the synthetic account and enter it in the portal.
