import {readFile} from "node:fs/promises";
const file=process.argv[2]??new URL("../infrastructure/governance/approved.json",import.meta.url);
const record=JSON.parse(await readFile(file,"utf8"));
const problems=[];
if(!/^IC-\d+$/.test(record.issue??""))problems.push("Missing traceable issue");
if(!/^\d+\.\d+\.\d+$/.test(record.version??"") || record.releaseTag!=="v"+record.version)
  problems.push("Version and release tag must match");
if(record.decision!=="approved")problems.push("Change has no approval");
if(!Array.isArray(record.changes)||!record.changes.length)problems.push("Change inventory missing");
for(const category of [...(record.changes??[]),"release"])
  if(typeof record.reviewers?.[category]!=="string"||!record.reviewers[category].trim())problems.push("Missing "+category+" reviewer");
if(record.changes?.includes("migration"))for(const check of ["constraints","rollback","indexes"])
  if(!record.migrationChecks?.includes(check))problems.push("Missing migration check: "+check);
console.log(JSON.stringify({issue:record.issue,version:record.version,accepted:!problems.length,problems},null,2));
if(problems.length)process.exitCode=1;

