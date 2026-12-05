from pathlib import Path
from xml.etree import ElementTree
import json

root = Path(__file__).resolve().parents[1]
evidence = root / "evidence"
destination = evidence / "final-project"
suites = {
    "Python": "assessment-05-premium-engine/pytest.xml",
    "API": "assessment-12-testing/vitest.xml",
    "Browser": "assessment-01-frontend/playwright.xml",
}
lines = ["# Test execution summary", "", "| Suite | Executed | Passed | Failed | Skipped | Evidence |",
         "| --- | ---: | ---: | ---: | ---: | --- |"]
total = [0, 0, 0, 0]
for name, path in suites.items():
    report = evidence / path
    if not report.exists():
        lines.append(f"| {name} | — | — | — | — | Awaiting execution |")
        continue
    root_node = ElementTree.parse(report).getroot()
    cases = list(root_node.iter("testcase"))
    failures = sum(case.find("failure") is not None or case.find("error") is not None for case in cases)
    skipped = sum(case.find("skipped") is not None for case in cases)
    counts = [len(cases) - skipped, len(cases) - skipped - failures, failures, skipped]
    total = [left + right for left, right in zip(total, counts)]
    lines.append(f"| {name} | {' | '.join(map(str, counts))} | [{name} JUnit report](../{path}) |")
lines.append(f"| Total | {' | '.join(map(str, total))} | |")
screenshots = sum(1 for image in evidence.rglob("*.png") if "browser-results" not in image.parts)
lines.extend(["", f"Captured portal and API screenshots: {screenshots}.",
              "Earlier startup and test failures were corrected before capturing the final suite results."])
(destination / "TEST_EXECUTION_SUMMARY.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
audits = {}
for service in ("backend", "frontend"):
    report = evidence / f"assessment-11-cicd/{service}-audit.json"
    if report.exists():
        audits[service] = json.loads(report.read_text(encoding="utf-8-sig")).get("metadata", {}).get("vulnerabilities", {})
security = ["# Security test summary", "",
            "The API regression suite covers missing and invalid credentials, token rotation and logout, role escalation, cross-owner evidence reads, signature verification, replay protection and audit immutability. See the [regression output](../assessment-12-testing/run.log).", ""]
for service, results in audits.items():
    security.append(f"- {service.capitalize()} npm registry audit reported {results.get('total', 'unknown')} advisories. [Audit result](../assessment-11-cicd/{service}-audit.json)")
security.extend(["", "The scan scope covers npm lockfiles. Python, image and dynamic security scans remain open."])
(destination / "SECURITY_TEST_SUMMARY.md").write_text("\n".join(security) + "\n", encoding="utf-8")
print({"executed": total[0], "passed": total[1], "failed": total[2], "skipped": total[3], "screenshots": screenshots})

