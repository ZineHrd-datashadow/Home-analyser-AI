from datetime import datetime, timezone
from sqlalchemy import create_engine, String, Text, Boolean, Integer, BigInteger, Float, DateTime, ForeignKey, Index
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker
import uuid
from .config import settings

class Base(DeclarativeBase): pass

def now(): return datetime.now(timezone.utc)

class User(Base):
    __tablename__ = "users"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    email: Mapped[str] = mapped_column(String, unique=True, index=True)
    display_name: Mapped[str] = mapped_column("display_name", String, default="Analyst")
    avatar_url: Mapped[str | None] = mapped_column("avatar_url", Text, nullable=True)
    password_hash: Mapped[str] = mapped_column("password_hash", Text)
    email_verified_at: Mapped[datetime | None] = mapped_column("email_verified_at", DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column("created_at", DateTime(timezone=True), default=now)
    last_login_at: Mapped[datetime | None] = mapped_column("last_login_at", DateTime(timezone=True), nullable=True)

class Session(Base):
    __tablename__ = "sessions"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column("user_id", UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True)
    token_hash: Mapped[str] = mapped_column("token_hash", Text, unique=True)
    user_agent: Mapped[str | None] = mapped_column("user_agent", Text, nullable=True)
    expires_at: Mapped[datetime] = mapped_column("expires_at", DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column("created_at", DateTime(timezone=True), default=now)

class PasswordReset(Base):
    __tablename__ = "password_resets"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column("user_id", UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True)
    token_hash: Mapped[str] = mapped_column("token_hash", Text, unique=True)
    consumed_at: Mapped[datetime | None] = mapped_column("consumed_at", DateTime(timezone=True), nullable=True)
    expires_at: Mapped[datetime] = mapped_column("expires_at", DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column("created_at", DateTime(timezone=True), default=now)

class Project(Base):
    __tablename__ = "projects"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column("user_id", UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String)
    description: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column("created_at", DateTime(timezone=True), default=now)
    updated_at: Mapped[datetime] = mapped_column("updated_at", DateTime(timezone=True), default=now)

class Dataset(Base):
    __tablename__ = "datasets"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column("project_id", UUID(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[uuid.UUID] = mapped_column("user_id", UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String)
    split: Mapped[str] = mapped_column(String, default="train")
    source: Mapped[str] = mapped_column(String, default="upload")
    storage_path: Mapped[str | None] = mapped_column("storage_path", Text, nullable=True)
    row_count: Mapped[int] = mapped_column("row_count", Integer, default=0)
    column_count: Mapped[int] = mapped_column("column_count", Integer, default=0)
    metadata_json: Mapped[dict] = mapped_column("metadata", JSONB, default=dict)
    created_at: Mapped[datetime] = mapped_column("created_at", DateTime(timezone=True), default=now)

class DatasetRecord(Base):
    __tablename__ = "dataset_records"
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    dataset_id: Mapped[uuid.UUID] = mapped_column("dataset_id", UUID(as_uuid=True), ForeignKey("datasets.id", ondelete="CASCADE"), index=True)
    row_index: Mapped[int] = mapped_column("row_index", Integer)
    record_id: Mapped[int | None] = mapped_column("record_id", Integer, nullable=True)
    data: Mapped[dict] = mapped_column(JSONB)

class Model(Base):
    __tablename__ = "models"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column("project_id", UUID(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[uuid.UUID] = mapped_column("user_id", UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String)
    algorithm: Mapped[str] = mapped_column(String)
    metrics: Mapped[dict] = mapped_column(JSONB, default=dict)
    configuration: Mapped[dict] = mapped_column(JSONB, default=dict)
    artifact: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    artifact_path: Mapped[str | None] = mapped_column("artifact_path", Text, nullable=True)
    is_active: Mapped[bool] = mapped_column("is_active", Boolean, default=False)
    version: Mapped[int] = mapped_column(Integer, default=1)
    created_at: Mapped[datetime] = mapped_column("created_at", DateTime(timezone=True), default=now)

class Experiment(Base):
    __tablename__ = "experiments"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column("project_id", UUID(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[uuid.UUID] = mapped_column("user_id", UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True)
    model_id: Mapped[uuid.UUID | None] = mapped_column("model_id", UUID(as_uuid=True), ForeignKey("models.id", ondelete="SET NULL"), nullable=True)
    name: Mapped[str] = mapped_column(String)
    algorithm: Mapped[str] = mapped_column(String)
    parameters: Mapped[dict] = mapped_column(JSONB, default=dict)
    features: Mapped[dict] = mapped_column(JSONB, default=dict)
    metrics: Mapped[dict] = mapped_column(JSONB, default=dict)
    validation: Mapped[dict] = mapped_column(JSONB, default=dict)
    diagnostics: Mapped[list] = mapped_column(JSONB, default=list)
    status: Mapped[str] = mapped_column(String, default="completed")
    duration_ms: Mapped[int] = mapped_column("duration_ms", Integer, default=0)
    created_at: Mapped[datetime] = mapped_column("created_at", DateTime(timezone=True), default=now)

class Prediction(Base):
    __tablename__ = "predictions"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column("project_id", UUID(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[uuid.UUID] = mapped_column("user_id", UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True)
    model_id: Mapped[uuid.UUID | None] = mapped_column("model_id", UUID(as_uuid=True), ForeignKey("models.id", ondelete="SET NULL"), nullable=True)
    input_features: Mapped[dict] = mapped_column("input_features", JSONB, default=dict)
    predicted_price: Mapped[float] = mapped_column("predicted_price", Float)
    prediction_interval: Mapped[dict] = mapped_column("prediction_interval", JSONB, default=dict)
    contributions: Mapped[list] = mapped_column(JSONB, default=list)
    similar: Mapped[list] = mapped_column(JSONB, default=list)
    created_at: Mapped[datetime] = mapped_column("created_at", DateTime(timezone=True), default=now)

class Diagnostic(Base):
    __tablename__ = "diagnostics"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column("project_id", UUID(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[uuid.UUID] = mapped_column("user_id", UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True)
    scope: Mapped[str] = mapped_column(String, default="dataset")
    severity: Mapped[str] = mapped_column(String, default="info")
    category: Mapped[str] = mapped_column(String)
    title: Mapped[str] = mapped_column(String)
    description: Mapped[str] = mapped_column(Text, default="")
    evidence: Mapped[dict] = mapped_column(JSONB, default=dict)
    affected_features: Mapped[list] = mapped_column("affected_features", JSONB, default=list)
    recommendation: Mapped[str] = mapped_column(Text, default="")
    repairable: Mapped[bool] = mapped_column("repairable", Boolean, default=False)
    resolved_at: Mapped[datetime | None] = mapped_column("resolved_at", DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column("created_at", DateTime(timezone=True), default=now)

class RepairHistory(Base):
    __tablename__ = "repair_history"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column("project_id", UUID(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[uuid.UUID] = mapped_column("user_id", UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True)
    operation: Mapped[str] = mapped_column(String)
    affected_features: Mapped[list] = mapped_column("affected_features", JSONB, default=list)
    result: Mapped[dict] = mapped_column(JSONB, default=dict)
    approved_by: Mapped[str] = mapped_column("approved_by", String, default="user")
    created_at: Mapped[datetime] = mapped_column("created_at", DateTime(timezone=True), default=now)

class UserSettings(Base):
    __tablename__ = "user_settings"
    user_id: Mapped[uuid.UUID] = mapped_column("user_id", UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    theme: Mapped[str] = mapped_column(String, default="dark")
    preferences: Mapped[dict] = mapped_column(JSONB, default=dict)
    updated_at: Mapped[datetime] = mapped_column("updated_at", DateTime(timezone=True), default=now)

class SyncLog(Base):
    __tablename__ = "sync_log"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column("user_id", UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True)
    project_id: Mapped[uuid.UUID | None] = mapped_column("project_id", UUID(as_uuid=True), nullable=True)
    direction: Mapped[str] = mapped_column(String, default="push")
    entity: Mapped[str] = mapped_column(String)
    entity_count: Mapped[int] = mapped_column("entity_count", Integer, default=0)
    status: Mapped[str] = mapped_column(String, default="success")
    message: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column("created_at", DateTime(timezone=True), default=now)

class GeoLayer(Base):
    __tablename__ = "geo_layers"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column("project_id", UUID(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[uuid.UUID] = mapped_column("user_id", UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String)
    kind: Mapped[str] = mapped_column(String, default="geojson")
    provenance: Mapped[str] = mapped_column(String, default="user-import")
    geometry: Mapped[dict] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column("created_at", DateTime(timezone=True), default=now)

db_url = settings.database_url
if db_url.startswith("postgres://"):
    db_url = db_url.replace("postgres://", "postgresql+psycopg://", 1)
elif db_url.startswith("postgresql://"):
    db_url = db_url.replace("postgresql://", "postgresql+psycopg://", 1)
engine = create_engine(db_url, pool_pre_ping=True) if db_url else None
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False) if engine else None

def get_db():
    if SessionLocal is None: raise RuntimeError("DATABASE_URL is missing. Configure backend/.env")
    db = SessionLocal()
    try: yield db
    finally: db.close()

def init_db():
    if engine is None: raise RuntimeError("DATABASE_URL is missing. Configure backend/.env")
    Base.metadata.create_all(engine)
