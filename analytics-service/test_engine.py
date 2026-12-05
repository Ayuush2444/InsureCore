from datetime import date
from decimal import Decimal
from time import perf_counter

import pytest
from fastapi.testclient import TestClient

from app import app
from engine import eligibility, premium

D = Decimal
client = TestClient(app)


@pytest.mark.parametrize(("incident", "eligible"), [
    ("2020-01-01", True), ("2020-12-31", True), ("2019-12-31", False),
    ("2021-01-01", False), ("2099-01-01", False),
])
def test_coverage_dates(incident, eligible):
    result = eligibility(date(2020, 1, 1), date(2020, 12, 31), date.fromisoformat(incident),
                         D("100"), D("10"), D("50"), False, "2026.1")
    assert result["eligible"] is eligible


@pytest.mark.parametrize(("requested", "limit", "deductible", "excluded", "payout"), [
    ("50", "100", "10", False, "40.00"), ("100", "100", "10", False, "90.00"),
    ("110", "100", "10", False, "90.00"), ("9", "100", "10", False, "0.00"),
    ("10", "100", "10", False, "0.00"), ("100", "100", "100", False, "0.00"),
    ("100", "0", "0", False, "0.00"), ("100", "100", "10", True, "0.00"),
])
def test_coverage_boundaries(requested, limit, deductible, excluded, payout):
    result = eligibility(date(2020, 1, 1), date(2020, 12, 31), date(2020, 2, 3),
                         D(limit), D(deductible), D(requested), excluded, "2026.1")
    assert str(result["payout"]) == payout


@pytest.mark.parametrize(("patch", "status"), [
    ({}, 200), ({"base":"-1"}, 422), ({"version":"unknown"}, 422),
    ({"deductible":"1001"}, 422), ({"base":"0.001"}, 422), ({"risk":"invalid"}, 422),
])
def test_rating_contract(patch, status):
    response = client.post("/v1/premium", json={
        "base":"100", "limit":"1000", "deductible":"100", "risk":"standard", "loyalty":True,
        "version":"2026.1", **patch})
    assert response.status_code == status
    if status == 200:
        assert response.json() == {"version":"2026.1", "gross":"103.60", "discount":"5.18",
                                   "net":"98.42", "tax":"9.84", "total":"108.26"}


def test_zero_premium_and_half_up_rounding():
    assert premium(D("0"), D("0"), D("0"), "standard", False, "2026.1")["total"] == D("0")
    assert premium(D("0.05"), D("0"), D("0"), "standard", False, "2026.1")["tax"] == D("0.01")


def test_analytics_contract():
    sample = {"id":"one", "customer":"synthetic", "product":"Home", "region":"North",
              "incident":"2026-01-01", "submitted":"2026-01-01T10:00:00Z",
              "decided":"2026-01-01T12:00:00Z", "status":"SETTLED", "amount":"10000", "paid":"50"}
    response = client.post("/v1/analytics", json=[sample, {**sample, "id":"two"}])
    assert response.status_code == 200
    data = response.json()
    assert data["settled"] == "100.00"
    assert data["medianHours"] == 2
    assert data["possibleDuplicates"] == ["one", "two"]
    assert data["highValue"] == ["one", "two"]


def test_processing_benchmark(capsys):
    started = perf_counter()
    for _ in range(5000):
        assert premium(D("100"), D("1000"), D("0"), "standard", False, "2026.1")["total"] == D("114.40")
    elapsed = perf_counter() - started
    print(f"5000 verified Decimal calculations in {elapsed:.6f}s")
    assert elapsed < 5

