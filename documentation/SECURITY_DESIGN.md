# Security design

Use signed, short-lived JWTs backed by revocable sessions, salted scrypt credentials, process-local secrets, backend role checks and resource checks, and application rate limits. Mutations use parameterized SQL and safe failures. Document bytes are served as attachments after scope and integrity checks. Audit auth failures by correlation ID without logging credentials.

Before real-world use, use a dedicated database runtime role, move refresh tokens to secure same-site HTTP-only cookies, configure CSP and HTTPS end to end, add external file malware scanning, and review retention and incident procedures.
