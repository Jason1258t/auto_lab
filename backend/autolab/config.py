"""App settings, read from environment variables and `.env`."""

from functools import lru_cache
from typing import Annotated, Literal

from pydantic import (
    BaseModel,
    Field,
    HttpUrl,
    PositiveInt,
    SecretStr,
    field_validator,
    model_validator,
)
from pydantic_settings import BaseSettings, SettingsConfigDict


class ModuleSettings(BaseModel):
    url: HttpUrl
    tool: str
    kind: Literal["mcp_search", "mcp_context"]
    workspaces: list[int] = []
    public: bool = Field(default=False, strict=True)
    token: SecretStr | None = None

    def allows(self, workspace_id: int) -> bool:
        return self.public or workspace_id in self.workspaces

    @field_validator("url")
    @classmethod
    def validate_url(cls, value: HttpUrl) -> HttpUrl:
        if (
            value.scheme != "https"
            or value.username
            or value.password
            or value.query
            or value.fragment
        ):
            raise ValueError("use an HTTPS endpoint without embedded credentials")
        return value


PoolName = Annotated[str, Field(pattern=r"^[a-z][a-z0-9_]{0,31}$")]


class GatewayLimit(BaseModel):
    model_config = {"extra": "forbid"}
    concurrent: PositiveInt
    rpm: PositiveInt | None = None


class Settings(BaseSettings):
    cloud_socket: str | None = None
    mcp_modules: dict[str, ModuleSettings] = {}
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str
    # Separate database for pytest; the tests never use database_url.
    test_database_url: str | None = None

    # Auth. jwt_secret is checked when the API starts (auth step).
    jwt_secret: str = ""
    access_token_minutes: int = 15
    refresh_token_days: int = 30
    # After a refresh, the previous refresh token still works this long.
    refresh_grace_seconds: int = 10
    # The refresh cookie is HTTPS-only. Browsers accept that on localhost;
    # a server without HTTPS (plain http://192.168.0.101) needs False until
    # HTTPS exists (BACKLOG.md). Never False on a public address.
    cookie_secure: bool = True

    # Log store for full LLM prompts and outputs.
    log_store: Literal["mongo", "file"] = "file"
    mongo_url: str = "mongodb://localhost:27017"
    mongo_db: str = "autolab"

    # Search service (SearxNG, JSON API) and page downloads
    searxng_url: str = "http://localhost:8888"
    fetch_user_agent: str = "ScienceRoom/0.1 (research assistant)"

    # Control service
    gateway_store_url: str | None = None
    gateway_token_file: str | None = None
    # Extra operator-approved roots, keyed by label.
    gateway_endpoints: dict[str, tuple[Literal["openai_compatible", "anthropic"], str]] = {}
    provider_credentials: dict[str, tuple[str, SecretStr]] = {}
    nats_url: SecretStr = SecretStr("nats://127.0.0.1:4222")
    test_nats_url: SecretStr | None = None
    pool_limits: dict[PoolName, PositiveInt] = {"default": 1}
    provider_pools: dict[PositiveInt, PoolName] = {}
    # Only these providers run on worker hosts. Protocol does not imply placement.
    worker_min_ram_mb: PositiveInt = 128
    worker_turn_timeout_seconds: PositiveInt = 300
    worker_max_interruptions: PositiveInt = 3
    worker_provider_ids: set[PositiveInt] = set()
    gateway_limits: dict[PositiveInt, GatewayLimit] = {}
    control_host: str = "127.0.0.1"
    control_port: PositiveInt = 8765
    worker_tokens_dir: str = "/etc/autolab/workers"

    log_cleanup_seconds: float = 300.0
    # The first call of a model (speed unknown) and the upper bound; later
    # calls get a timeout from the model's measured speed (llm_manager).
    llm_timeout_seconds: float = 300.0

    data_dir: str = "data"
    max_upload_bytes: int = 50 * 1024 * 1024  # one workspace file
    pipelines_dir: str = "pipelines"
    # Pipelines uploaded in the admin page (shared by api and control).
    uploaded_pipelines_dir: str = "data/pipelines"
    # The built React app; served by the API when it exists (Docker image).
    frontend_dir: str = "frontend/dist"
    cors_origins: list[str] = ["http://localhost:5173"]

    @model_validator(mode="after")
    def check_pools(self):
        required = {"default", *self.provider_pools.values()}
        if missing := required - self.pool_limits.keys():
            raise ValueError(f"Missing pool limits for {sorted(missing)}")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
