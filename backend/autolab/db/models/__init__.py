"""All ORM models. Import from here, so that every table is registered
on `Base.metadata` (Alembic needs the full list)."""

from autolab.db.models.audit import ActivityEvent
from autolab.db.models.auth import (
    Admin,
    AuthProvider,
    AuthSession,
    PasswordCredential,
    UserIdentity,
)
from autolab.db.models.base import Base
from autolab.db.models.catalog import (
    AccountGateway,
    Capability,
    Model,
    ModelCapability,
    ModelProvider,
    WorkspaceGateway,
)
from autolab.db.models.files import WorkspaceFile
from autolab.db.models.people import Membership, Role, User, Workspace
from autolab.db.models.results import (
    Publication,
    PublicationFork,
    PublicationRating,
    Publisher,
    Quote,
    TaskOrigin,
    TaskReview,
    Work,
    WorkRevision,
    WorkSource,
)
from autolab.db.models.tasks import (
    LlmCall,
    LlmResponse,
    LogDeletion,
    Pipeline,
    PipelineVersion,
    Task,
    TaskFileDeletion,
    TaskStep,
)

__all__ = [
    "AccountGateway",
    "ActivityEvent",
    "Admin",
    "AuthProvider",
    "AuthSession",
    "Base",
    "Capability",
    "LlmCall",
    "LlmResponse",
    "LogDeletion",
    "Membership",
    "Model",
    "ModelCapability",
    "ModelProvider",
    "PasswordCredential",
    "Pipeline",
    "PipelineVersion",
    "Publication",
    "PublicationFork",
    "PublicationRating",
    "Publisher",
    "Quote",
    "Role",
    "Task",
    "TaskOrigin",
    "TaskReview",
    "TaskStep",
    "User",
    "UserIdentity",
    "Work",
    "WorkSource",
    "WorkRevision",
    "TaskFileDeletion",
    "Workspace",
    "WorkspaceFile",
    "WorkspaceGateway",
]
