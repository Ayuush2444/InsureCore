# Premium calculation rules

Rule 2026.1 uses base plus 0.4% of the difference between coverage and deductible, multiplied by 1.00 for standard or 1.35 for elevated risk. The optional loyalty discount is 5% and tax is 10% of net premium. Each currency component uses Decimal half-up rounding to cents. A base of 100.00, limit of 1000.00 and deductible of 100.00 yields gross 103.60. Loyalty lowers net to 98.42 and tax brings total to 108.26.

Eligibility requires an incident within the inclusive term and no later than today, available coverage, and a category outside exclusions. The payout is max(0, min(requested, limit) minus deductible). Product versions are retained in quote history. Editing the Python implementation of an existing rule would change historical reproducibility, so release a new version when changing calculations.

