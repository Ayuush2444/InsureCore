# Security test summary

The API regression suite covers missing and invalid credentials, token rotation and logout, role escalation, cross-owner evidence reads, signature verification, replay protection and audit immutability. See the [regression output](../assessment-12-testing/run.log).

- Backend npm registry audit reported 0 advisories. [Audit result](../assessment-11-cicd/backend-audit.json)
- Frontend npm registry audit reported 0 advisories. [Audit result](../assessment-11-cicd/frontend-audit.json)

The scan scope covers npm lockfiles. Python, image and dynamic security scans remain open.
