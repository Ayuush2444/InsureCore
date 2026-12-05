from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field, AwareDatetime, model_validator

from engine import analytics, eligibility, premium

app = FastAPI(title="InsureCore Processing", version="1.0")
Amount = Annotated[Decimal, Field(ge=0, max_digits=14, decimal_places=2)]


class Rating(BaseModel):
    base: Amount
    limit: Amount
    deductible: Amount
    risk: Literal["standard", "elevated"]
    loyalty: bool = False
    version: str


class Eligibility(BaseModel):
    start: date
    end: date
    incident: date
    limit: Amount
    deductible: Amount
    requested: Amount
    excluded: bool = False
    version: str


class ClaimMetric(BaseModel):
    id: str
    customer: str
    product: str
    region: str
    status: str
    incident: date
    submitted: AwareDatetime
    decided: AwareDatetime | None = None
    amount: Amount
    paid: Amount = Decimal("0")

    @model_validator(mode="after")
    def check_period(self):
        if self.decided and self.decided < self.submitted:
            raise ValueError("Decision precedes submission")
        return self


@app.get("/health")
def health():
    return {"status": "ok"}


def calculate(function, request):
    try:
        return {key: str(value) if isinstance(value, Decimal) else value
                for key, value in function(**request.model_dump()).items()}
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error


@app.post("/v1/premium")
def rate(request: Rating):
    return calculate(premium, request)


@app.post("/v1/eligibility")
def check(request: Eligibility):
    return calculate(eligibility, request)


@app.post("/v1/analytics")
def report(rows: Annotated[list[ClaimMetric], Field(max_length=10000)]):
    result = analytics(rows)
    result["settled"] = str(result["settled"])
    return result

