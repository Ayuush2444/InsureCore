# Capstone challenge

The Express regression suite creates an eligible claim, rejects approval until a document is verified, races two approval requests, then sends concurrent payout requests with the same key. It also checks that a separate payout attempt conflicts and that exactly one payment row exists for the claim. PostgreSQL holds the row lock and enforces unique decision and settlement-payment identities. Python tests cover effective dates, expiry inclusivity, exclusions, missing coverage and deductible boundaries.
