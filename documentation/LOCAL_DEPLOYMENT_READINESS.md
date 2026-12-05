# Local deployment readiness

The Compose stack binds published services to loopback. Enable the optional Caddy HTTPS profile with `docker compose --profile https up -d --build --wait`. It serves the portal and API from `https://localhost:14412`. Caddy stores its development CA under `.local-data/caddy/caddy/pki/authorities/local/root.crt`. Run `. ./scripts/local-env.ps1` and `./.venv/Scripts/python.exe scripts/check-https.py` to verify the certificate and authenticated API. The check trusts the certificate only for its own connection.

A public environment would use a trusted hostname certificate and separate database and analytics networks. Deployment review also requires separate database grants, managed backup keys, scheduled recovery exercises and audit export.

