from http.client import HTTPSConnection
import json
import os
from pathlib import Path
import ssl

root = Path(__file__).resolve().parents[1]
ca = root / ".local-data/caddy/caddy/pki/authorities/local/root.crt"
connection = HTTPSConnection("localhost", 14412, timeout=10, context=ssl.create_default_context(cafile=str(ca)))


def request(method, url, expected, body=None, token=None):
    headers = {"Content-Type": "application/json"} if body else {}
    if token:
        headers["Authorization"] = "Bearer " + token
    connection.request(method, url, body=json.dumps(body) if body else None, headers=headers)
    response = connection.getresponse()
    payload = response.read()
    if response.status != expected:
        raise RuntimeError(f"{method} {url} returned {response.status}, expected {expected}")
    return payload


try:
    portal = request("GET", "/", 200)
    assert b"InsureCore" in portal
    readiness = json.loads(request("GET", "/ready", 200))
    credentials = {"email": "policyholder@insurecore.test", "password": os.environ["DEMO_PASSWORD"]}
    session = json.loads(request("POST", "/api/v1/auth/login", 200, credentials))["data"]
    try:
        identity = json.loads(request("GET", "/api/v1/me", 200, token=session["accessToken"]))["data"]
        assert identity["role"] == "policyholder"
    finally:
        request("POST", "/api/v1/auth/logout", 204, token=session["accessToken"])
    report = {"host": "localhost:14412", "certificate_verified": True, "readiness": readiness,
              "portal_status": 200, "authenticated_api_status": 200, "logout_status": 204}
    (root / "evidence/assessment-14-deployment/https-readiness.json").write_text(
        json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report))
finally:
    connection.close()

