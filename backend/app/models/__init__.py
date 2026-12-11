"""Modelo de datos relacional.

Principios:
- Personas (persons) y bienes (parcels/properties) son entidades separadas; se relacionan
  mediante tablas intermedias (ownerships, case_parties) -> N:M.
- Toda afirmación sobre personas lleva nivel de evidencia (hecho_acreditado / indicio /
  hipotesis / pendiente) y fuente.
- Identificadores UUID en todas las tablas; referencias catastrales con índice único.
"""
from app.models.territory import Municipality, ExplorationCell  # noqa: F401
from app.models.cadastre import Parcel, Building, Property  # noqa: F401
from app.models.people import Person, Ownership, RegistryEstate  # noqa: F401
from app.models.crm import (  # noqa: F401
    PipelineStage,
    Case,
    CaseParty,
    Succession,
    Note,
    Attachment,
    Evidence,
    ContactLead,
    Deal,
    LegalTask,
    Activity,
)
from app.models.notices import OfficialNotice, NoticeScanDay  # noqa: F401
from app.models.ops import (  # noqa: F401
    User,
    DataSource,
    SourceQuery,
    Automation,
    JobRun,
    CostEntry,
    Budget,
    DailyReport,
)
