import uuid

from sqlalchemy.orm import Session

from app.models import Activity


def record(
    db: Session,
    *,
    action: str,
    entity_type: str,
    summary: str,
    entity_id: str | uuid.UUID | None = None,
    case_id: uuid.UUID | None = None,
    actor=None,
    actor_label: str | None = None,
    data: dict | None = None,
) -> Activity:
    a = Activity(
        actor_id=getattr(actor, "id", None),
        actor_label=actor_label or getattr(actor, "full_name", None) or "sistema",
        case_id=case_id,
        entity_type=entity_type,
        entity_id=str(entity_id) if entity_id else None,
        action=action,
        summary=summary,
        data=data or {},
    )
    db.add(a)
    return a
