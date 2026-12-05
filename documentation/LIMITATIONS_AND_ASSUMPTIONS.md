# Limitations and assumptions

InsureCore assumes a single currency, synthetic claims, one product coverage limit and deductible per version, and a fixed Python rating rule release. Endorsements change the active term's insured name. Evidence is stored as PostgreSQL bytes. Agent customer assignment is seeded and portal screens consolidate related operations in role-scoped tables with dialogs. The local reset workflow requires database operator access to its sandbox inbox.

The coverage catalog, historical policy endorsements, standalone rules management, richer reporting, full incident exercises and formal rubric evidence remain partial. See [project status](../PROJECT_STATUS.md) for verified results and implementation gaps.
