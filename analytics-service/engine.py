from collections import Counter
from datetime import date
from decimal import Decimal, ROUND_HALF_UP
from statistics import median

RULES = {"2026.1": {
    "rate": Decimal("0.004"), "tax": Decimal("0.10"),
    "risk": {"standard": Decimal("1"), "elevated": Decimal("1.35")},
    "discount": Decimal("0.05"),
}}


def money(value):
    return value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def premium(base, limit, deductible, risk, loyalty, version):
    if version not in RULES or risk not in RULES[version]["risk"]:
        raise ValueError("Unknown rating rule or risk class")
    if min(base, limit, deductible) < 0 or deductible > limit:
        raise ValueError("Invalid base premium or coverage")
    rule = RULES[version]
    gross = money((base + (limit - deductible) * rule["rate"]) * rule["risk"][risk])
    discount = money(gross * rule["discount"]) if loyalty else Decimal("0.00")
    net = gross - discount
    tax = money(net * rule["tax"])
    return {"version": version, "gross": gross, "discount": discount,
            "net": net, "tax": tax, "total": net + tax}


def eligibility(start, end, incident, limit, deductible, requested, excluded, version):
    if version not in RULES:
        raise ValueError("Unknown rule version")
    if start > end or min(limit, deductible, requested) < 0 or deductible > limit:
        raise ValueError("Invalid policy period or coverage")
    reason = None
    if not start <= incident <= end or incident > date.today():
        reason = "Incident outside the eligible period"
    elif excluded:
        reason = "Incident excluded"
    elif not limit:
        reason = "Missing coverage"
    amount = Decimal("0") if reason else max(Decimal("0"), min(requested, limit) - deductible)
    return {"eligible": reason is None, "reason": reason, "payout": money(amount), "version": version}


def analytics(rows):
    status = Counter(row.status for row in rows)
    claims_by_customer = Counter(row.customer for row in rows)
    fingerprints = Counter((row.customer, row.product, row.incident, row.amount) for row in rows)
    durations = [(row.decided - row.submitted).total_seconds() / 3600 for row in rows if row.decided]
    return {
        "total": len(rows), "status": dict(status),
        "products": dict(Counter(row.product for row in rows)),
        "regions": dict(Counter(row.region for row in rows)),
        "monthly": dict(sorted(Counter(row.incident.isoformat()[:7] for row in rows).items())),
        "averageHours": round(sum(durations) / len(durations), 2) if durations else None,
        "medianHours": round(median(durations), 2) if durations else None,
        "settled": money(sum((row.paid for row in rows), Decimal("0"))),
        "backlog": sum(1 for row in rows if row.status in {
            "SUBMITTED", "UNDER_REVIEW", "EVIDENCE_REQUIRED", "ASSESSMENT_PENDING", "APPEAL_SUBMITTED"}),
        "highValue": [row.id for row in rows if row.amount >= Decimal("10000")],
        "possibleDuplicates": [row.id for row in rows
                               if fingerprints[row.customer, row.product, row.incident, row.amount] > 1],
        "frequentCustomers": [customer for customer, count in claims_by_customer.items() if count >= 3],
    }

