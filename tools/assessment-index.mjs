import {mkdir,writeFile} from "node:fs/promises";
const rows=[
 ["01","frontend","Six role workspaces, coverage comparison, quotes, claims, evidence and reports","frontend/app/page.tsx","frontend/test/portal.spec.ts","playwright.xml","Add more filter controls and end-to-end browser coverage for every staff journey", [23,19,10,10,11]],
 ["02","backend","Versioned insurance lifecycle API","backend/src/insurance.ts and backend/src/claims.ts","backend/test/api.test.ts","product-pagination.json","Expand granular resource endpoints, staff permissions and failure coverage", [24,20,11,11,11]],
 ["03","database","Normalized insurance records, constraints and transactions","database/001_core.sql","backend/test/api.test.ts","seed-counts.txt","Separate coverage taxonomy, premium rules, addresses and policy change history", [21,19,11,10,11]],
 ["04","security","JWT sessions, role and record authorization","backend/src/auth.ts","backend/test/api.test.ts","unauthenticated.json","Least-privilege runtime database access, hardened browser token storage and expired-token cases", [22,19,11,11,11]],
 ["05","premium-engine","Versioned Decimal rating and eligibility","analytics-service/engine.py","analytics-service/test_engine.py","pytest.xml","Expose a reviewed release workflow for configurable rule versions", [25,20,12,13,12]],
 ["06","analytics","Claims volumes, timing, trends and anomalies","analytics-service/app.py","analytics-service/test_engine.py","claim-metrics.json","Add benchmark for aggregate analytics and more portal charts", [23,19,11,10,11]],
 ["07","workflow","Claim transitions and single payout","backend/src/claims.ts","backend/test/api.test.ts","../assessment-12-testing/vitest.xml","Add distinct appeal reviewers, history UI and concurrent approval/rejection tests", [24,20,10,12,11]],
 ["08","integrations","Local payment, identity, evidence and notification adapters","integrations/README.md and workers/worker.mjs","backend/test/api.test.ts","worker-recovery.json","Exercise storage failures and split email and SMS histories", [21,18,10,10,11]],
 ["09","docker","Compose and local service health","compose.yaml","scripts/start-local.ps1","build.log","Add dedicated worker readiness and service restart tests", [24,20,11,10,11]],
 ["10","governance","Local change-review policy","scripts/governance.mjs","infrastructure/governance/rejected.json","approved-result.json","Bind review records to file diffs and enforce reviewer separation", [21,18,11,9,11]],
 ["11","cicd","Local verification pipeline and Actions example","scripts/ci.ps1","scripts/test.ps1","local-ci.log","Add dedicated lint, staging and coverage artifacts", [22,19,11,10,12]],
 ["12","testing","Policy, evidence and concurrent settlement regression tests","backend/test/api.test.ts","analytics-service/test_engine.py","vitest.xml","Add dependency outages, expiry of document permissions and all required browser journeys", [23,18,11,11,11]],
 ["13","api-documentation","OpenAPI, Swagger and Postman","backend/openapi.json","frontend/test/portal.spec.ts","swagger.png","Add richer per-response types and fully populated Postman environment examples", [21,18,10,9,11]],
 ["14","deployment","Local HTTPS and encrypted backup restore drill","scripts/restore-drill.ps1 and scripts/check-https.py","scripts/backup.mjs","restore-drill.log","Add audit monitoring, least-privilege grants and a longer recovery exercise", [21,19,11,11,11]],
 ["15","incidents","Incident register, response playbook and notification outage recovery","documentation/INCIDENT_RESPONSE.md and scripts/worker-recovery.ps1","backend/test/api.test.ts","incident-review.md","Run separately timestamped incident drills for every remaining scenario", [20,17,10,10,11]]
];
const root=new URL("../",import.meta.url);
const matrix=["# Assessment traceability","",
 "This matrix maps handbook objectives to local source and evidence. Each assessment remains partial against the full prompt and handbook checklists. The linked assessment notes identify remaining work. Git governance and deployment are limited to local demonstrations by request.","",
 "| Assessment | Handbook objective | Implementation | Verification source | Evidence | Remaining work |",
 "| --- | --- | --- | --- | --- | --- | --- |"];
const status=["# All 15 assessment status","",
 "Scores are provisional project self-evaluations. Maximum per assessment is 30 functional, 25 architecture, 15 code quality, 15 testing, and 15 documentation.","",
 "| Assessment | Functional | Architecture | Code | Tests | Documentation | Total | Status |","| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |"];
const index=["# Required evidence index","",
 "Use the individual assessment directories for recorded tests, API outputs, screenshots and explicit gaps. Some assessments share an artifact because the same execution verifies multiple objectives.",""];
const total=rows.reduce((sum,row)=>sum+row[7].reduce((a,b)=>a+b,0),0);
for(const [number,slug,objective,source,test,evidence,gap,score] of rows){
 const folder="assessment-"+number+"-"+slug;
 await mkdir(new URL("evidence/"+folder+"/",root),{recursive:true});
 const artifact=evidence.startsWith("../")?evidence:"./"+evidence;
 const paths=source.split(" and ").map(file=>"["+file+"](../../"+file+")").join(" and ");
 const points=score.reduce((a,b)=>a+b,0);
 await writeFile(new URL("evidence/"+folder+"/README.md",root),`# Assessment ${number} · ${objective}

## Implementation and acceptance

- [x] Local implementation supplied in ${paths}.
- [x] Project setup is in the [README](../../README.md).
- [ ] Every prompt-specific checklist and evidence item verified.

The verification source is [${test}](../../${test}). The principal evidence is [${evidence}](${artifact}). See the [test summary](../final-project/TEST_EXECUTION_SUMMARY.md) for captured results.

## Self-evaluation

| Dimension | Score |
| --- | ---: |
| Functional correctness | ${score[0]} / 30 |
| Architecture and technical implementation | ${score[1]} / 25 |
| Code quality and maintainability | ${score[2]} / 15 |
| Testing and error handling | ${score[3]} / 15 |
| Documentation and demonstration | ${score[4]} / 15 |
| Total | ${points} / 100 |

Priority improvement. ${gap}.
`);
 matrix.push("| "+number+" | "+objective+" | "+source.split(" and ").map(file=>"["+file+"](../"+file+")").join(" and ")+" | ["+test+"](../"+test+") | [Assessment evidence](../evidence/"+folder+"/README.md) | "+gap+" |");
 status.push("| "+number+" · "+slug+" | "+score.join(" | ")+" | "+points+" | Partial |");
 index.push("- [Assessment "+number+" · "+objective+"](../"+folder+"/README.md)");
}
status.push("","Provisional total **"+total+" / 1,500**.");
await writeFile(new URL("documentation/ASSESSMENT_TRACEABILITY_MATRIX.md",root),matrix.join("\n")+"\n");
await writeFile(new URL("evidence/final-project/ALL_15_ASSESSMENTS_STATUS.md",root),status.join("\n")+"\n");
await writeFile(new URL("evidence/final-project/REQUIRED_EVIDENCE_INDEX.md",root),index.join("\n")+"\n");

