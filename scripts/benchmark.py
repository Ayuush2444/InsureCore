from pathlib import Path
from sys import path
from time import perf_counter
import json
from decimal import Decimal

root = Path(__file__).resolve().parents[1]
path.insert(0, str(root / "analytics-service"))
from engine import premium

iterations = 20000
started = perf_counter()
for _ in range(iterations):
    result = premium(Decimal("100"), Decimal("1000"), Decimal("100"), "standard", True, "2026.1")
assert result["total"] == Decimal("108.26")
elapsed = perf_counter() - started
report = {"iterations": iterations, "elapsed_seconds": round(elapsed, 6),
          "calculations_per_second": round(iterations / elapsed), "sample_total": str(result["total"])}
folder = root / "evidence" / "assessment-05-premium-engine"
folder.mkdir(parents=True, exist_ok=True)
(folder / "benchmark.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
print(json.dumps(report))

