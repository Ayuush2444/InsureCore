# Local CI and release

```mermaid
flowchart LR
  Config --> Governance --> Builds --> Tests --> Audit --> Approval
  Tests --> Reports
```

Run `./scripts/ci.ps1` after starting the local services. Pass `-Images` for container builds or `-Browser` for Playwright. `infrastructure/governance/approved.json` records the local release approval fixture. The GitHub Actions artifact is manually triggerable if an evaluator later chooses to configure a repository. This assignment uses local execution.

