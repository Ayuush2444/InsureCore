# API architecture

REST endpoints use `/api/v1`. Responses contain `data`, and collection responses add `meta` with page, limit and total. Errors contain an operator correlation ID. The API echoes a generated `X-Request-Id` and writes request timing without credentials or record payloads. Collection queries accept search, status and sort. Use the Swagger contract or import the Postman collection in this directory.

Mutation idempotency is scoped to the actor plus key. The service locks that key, compares the stored request fingerprint and either replays the saved response or runs the transaction. A mismatched body yields a 409 conflict. Claim approval, issuance and payout also have resource-level guards when the caller omits the header.

