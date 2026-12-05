# Git governance simulation

A real protected branch would require a risk reviewer for rating changes, a policy reviewer for eligibility changes, a database reviewer for migrations, and a release reviewer. Require traceable issues, migration rollback notes, index review and a matching release tag. The local governance validator checks the supplied review manifest without Git operations. Run `node scripts/governance.mjs` for the approved example and `node scripts/governance.mjs infrastructure/governance/rejected.json` for the rejected example.

