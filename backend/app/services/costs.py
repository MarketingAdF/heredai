"""Control de costes: ningún proceso de pago se ejecuta sin presupuesto autorizado."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Budget, CostEntry


class BudgetExceeded(Exception):
    pass


def spent(db: Session, category: str, since: datetime) -> float:
    v = db.scalar(select(func.coalesce(func.sum(CostEntry.amount_eur), 0)).where(CostEntry.category == category, CostEntry.created_at >= since))
    return float(v or 0)


def check_budget(db: Session, category: str, amount_eur: float) -> None:
    """Lanza BudgetExceeded si el gasto supera el presupuesto. Sin presupuesto => 0 € autorizados."""
    b = db.scalar(select(Budget).where(Budget.category == category))
    if amount_eur <= 0:
        return
    if b is None or (float(b.monthly_limit_eur or 0) <= 0 and float(b.daily_limit_eur or 0) <= 0):
        raise BudgetExceeded(f"Sin presupuesto autorizado para '{category}'. Configúralo en Costes.")
    now = datetime.now(timezone.utc)
    day0 = now.replace(hour=0, minute=0, second=0, microsecond=0)
    month0 = day0.replace(day=1)
    if b.daily_limit_eur and spent(db, category, day0) + amount_eur > float(b.daily_limit_eur):
        if b.hard_stop:
            raise BudgetExceeded(f"Límite diario de '{category}' alcanzado")
    if b.monthly_limit_eur and spent(db, category, month0) + amount_eur > float(b.monthly_limit_eur):
        if b.hard_stop:
            raise BudgetExceeded(f"Límite mensual de '{category}' alcanzado")


def add_cost(db: Session, category: str, provider: str, amount_eur: float, description: str, units: float | None = None, unit_label: str | None = None, estimated: bool = True, case_id=None, job_run_id=None) -> CostEntry:
    c = CostEntry(category=category, provider=provider, amount_eur=amount_eur, units=units, unit_label=unit_label, estimated=estimated, description=description, case_id=case_id, job_run_id=job_run_id)
    db.add(c)
    return c


def summary(db: Session, days: int = 30) -> dict:
    since = datetime.now(timezone.utc) - timedelta(days=days)
    rows = db.execute(
        select(CostEntry.category, func.sum(CostEntry.amount_eur), func.count()).where(CostEntry.created_at >= since).group_by(CostEntry.category)
    ).all()
    day = func.date_trunc("day", CostEntry.created_at)
    by_day = db.execute(
        select(day, func.sum(CostEntry.amount_eur)).where(CostEntry.created_at >= since).group_by(day).order_by(day)
    ).all()
    budgets = db.scalars(select(Budget)).all()
    now = datetime.now(timezone.utc)
    month0 = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    return {
        "period_days": days,
        "by_category": [{"category": c, "amount_eur": float(a or 0), "entries": n} for c, a, n in rows],
        "by_day": [{"day": d.date().isoformat(), "amount_eur": float(a or 0)} for d, a in by_day],
        "budgets": [
            {
                "category": b.category,
                "monthly_limit_eur": float(b.monthly_limit_eur or 0),
                "daily_limit_eur": float(b.daily_limit_eur or 0),
                "hard_stop": b.hard_stop,
                "spent_month_eur": spent(db, b.category, month0),
                "authorized_by": b.authorized_by,
            }
            for b in budgets
        ],
        "total_eur": float(sum(float(a or 0) for _, a, _ in rows)),
    }
