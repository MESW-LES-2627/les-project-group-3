from typing import Annotated

from pydantic import AliasChoices, Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="PATAS_", env_file=".env")

    # Default points at the local docker-compose database, which has no TLS.
    database_url: Annotated[
        str,
        Field(validation_alias=AliasChoices("DATABASE_URL", "PATAS_DATABASE_URL")),
    ] = (
        "postgresql+asyncpg://patas_admin:securepassword@localhost:5433/patas_db"
        "?ssl=disable"
    )
    jwks_url: str = "http://localhost:3000/api/auth/jwks"
    jwt_issuer: str = "http://localhost:3000"
    jwt_audience: str = "http://localhost:3000"

    # Cloudflare R2 / S3. boto3 reads AWS_ACCESS_KEY_ID and
    # AWS_SECRET_ACCESS_KEY natively from the environment.
    aws_access_key_id: Annotated[
        str,
        Field(validation_alias=AliasChoices("AWS_ACCESS_KEY_ID")),
    ] = ""
    aws_secret_access_key: Annotated[
        str,
        Field(validation_alias=AliasChoices("AWS_SECRET_ACCESS_KEY")),
    ] = ""
    aws_s3_endpoint_url: Annotated[
        str,
        Field(validation_alias=AliasChoices("AWS_S3_ENDPOINT_URL")),
    ] = ""
    aws_storage_bucket_name: Annotated[
        str,
        Field(validation_alias=AliasChoices("AWS_STORAGE_BUCKET_NAME")),
    ] = ""
    public_upload_url: Annotated[
        str,
        Field(
            validation_alias=AliasChoices(
                "PUBLIC_UPLOAD_URL", "PATAS_PUBLIC_UPLOAD_URL"
            )
        ),
    ] = ""

    # Ably (US-21). Empty means no live updates: the app still works, and pages show
    # everything on reload. Never sent to the browser.
    ably_api_key: Annotated[
        str,
        Field(validation_alias=AliasChoices("ABLY_API_KEY", "PATAS_ABLY_API_KEY")),
    ] = ""

    # Where the site is, for the links in emails (US-33). No trailing slash needed.
    site_url: Annotated[
        str,
        Field(validation_alias=AliasChoices("SITE_URL", "PATAS_SITE_URL")),
    ] = "http://localhost:3000"

    # SMTP delivery. Defaults point at the local docker-compose Mailpit inbox.
    smtp_host: Annotated[
        str,
        Field(validation_alias=AliasChoices("SMTP_HOST", "PATAS_SMTP_HOST")),
    ] = "localhost"
    smtp_port: Annotated[
        int,
        Field(validation_alias=AliasChoices("SMTP_PORT", "PATAS_SMTP_PORT")),
    ] = 1025
    smtp_username: Annotated[
        str,
        Field(validation_alias=AliasChoices("SMTP_USERNAME", "PATAS_SMTP_USERNAME")),
    ] = ""
    smtp_password: Annotated[
        str,
        Field(validation_alias=AliasChoices("SMTP_PASSWORD", "PATAS_SMTP_PASSWORD")),
    ] = ""
    smtp_from: Annotated[
        str,
        Field(validation_alias=AliasChoices("SMTP_FROM", "PATAS_SMTP_FROM")),
    ] = "Patas <no-reply@patas.local>"
    smtp_use_tls: Annotated[
        bool,
        Field(validation_alias=AliasChoices("SMTP_USE_TLS", "PATAS_SMTP_USE_TLS")),
    ] = False
    smtp_start_tls: Annotated[
        bool,
        Field(validation_alias=AliasChoices("SMTP_START_TLS", "PATAS_SMTP_START_TLS")),
    ] = False

    internal_email_secret: Annotated[
        str,
        Field(
            validation_alias=AliasChoices(
                "INTERNAL_EMAIL_SECRET", "PATAS_INTERNAL_EMAIL_SECRET"
            )
        ),
    ] = ""

    # Per-client rate limits (Task #110, ADR 0050). Overridable via PATAS_RATE_LIMIT_*.
    rate_limit_username_max: Annotated[int, Field(gt=0)] = 30
    rate_limit_username_window_seconds: Annotated[int, Field(gt=0)] = 60
    rate_limit_matchmaker_feed_max: Annotated[int, Field(gt=0)] = 30
    rate_limit_matchmaker_feed_window_seconds: Annotated[int, Field(gt=0)] = 60
    rate_limit_reports_max: Annotated[int, Field(gt=0)] = 5
    rate_limit_reports_window_seconds: Annotated[int, Field(gt=0)] = 300

    @property
    def files_configured(self) -> bool:
        """Files in conversations need the keys and the bucket, not the public URL:
        they are never served from it (ADR 0030)."""
        return all(
            (
                self.aws_access_key_id,
                self.aws_secret_access_key,
                self.aws_s3_endpoint_url,
                self.aws_storage_bucket_name,
            )
        )

    @property
    def uploads_configured(self) -> bool:
        """Photo uploads need all of these; a missing one would give broken URLs."""
        return all(
            (
                self.aws_access_key_id,
                self.aws_secret_access_key,
                self.aws_s3_endpoint_url,
                self.aws_storage_bucket_name,
                self.public_upload_url,
            )
        )
