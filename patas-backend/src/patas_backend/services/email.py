from abc import ABC, abstractmethod
from dataclasses import dataclass
from email.message import EmailMessage as MimeMessage

import aiosmtplib

from patas_backend.config import Settings


class EmailDeliveryError(RuntimeError):
    """Raised when the configured mail transport fails to deliver a message."""


def _reject_header_injection(field: str, value: str) -> None:
    if "\r" in value or "\n" in value:
        raise ValueError(f"{field} must not contain line breaks")


@dataclass(frozen=True, slots=True)
class EmailMessage:
    """What to send and to whom — decoupled from how emails are delivered."""

    to: str
    subject: str
    text: str
    html: str | None = None

    def __post_init__(self) -> None:
        to = self.to.strip()
        _reject_header_injection("to", to)
        local, sep, domain = to.partition("@")
        if not sep or not local or not domain or " " in to:
            raise ValueError("to must be a valid email address")

        subject = self.subject.strip()
        _reject_header_injection("subject", subject)
        if not subject:
            raise ValueError("subject must not be blank")

        if not self.text.strip():
            raise ValueError("text must not be blank")

        if self.html is not None and not self.html.strip():
            raise ValueError("html must not be blank when provided")

        object.__setattr__(self, "to", to)
        object.__setattr__(self, "subject", subject)


@dataclass(frozen=True, slots=True)
class SmtpConfig:
    """Connection parameters for an SMTP relay or local Mailpit inbox."""

    host: str
    port: int
    from_address: str
    username: str | None = None
    password: str | None = None
    use_tls: bool = False
    start_tls: bool = False
    timeout_seconds: float = 10.0

    def __post_init__(self) -> None:
        host = self.host.strip()
        if not host:
            raise ValueError("SMTP host must not be blank")
        if not (1 <= self.port <= 65535):
            raise ValueError("SMTP port must be between 1 and 65535")

        from_address = self.from_address.strip()
        _reject_header_injection("from_address", from_address)
        if not from_address:
            raise ValueError("SMTP from_address must not be blank")

        if self.use_tls and self.start_tls:
            raise ValueError("SMTP use_tls and start_tls cannot both be enabled")
        if self.timeout_seconds <= 0:
            raise ValueError("SMTP timeout_seconds must be positive")
        if (self.username is None) != (self.password is None):
            raise ValueError("SMTP username and password must be set together")

        object.__setattr__(self, "host", host)
        object.__setattr__(self, "from_address", from_address)


class EmailSender(ABC):
    """Port (Strategy) for outbound platform email delivery."""

    @abstractmethod
    async def send(self, message: EmailMessage) -> None:
        raise NotImplementedError


class SmtpEmailSender(EmailSender):
    """Sends emails through SMTP (local Mailpit or staging/production relay)."""

    def __init__(self, config: SmtpConfig) -> None:
        self._config = config

    @property
    def config(self) -> SmtpConfig:
        return self._config

    def build_mime_message(self, message: EmailMessage) -> MimeMessage:
        mime = MimeMessage()
        mime["From"] = self._config.from_address
        mime["To"] = message.to
        mime["Subject"] = message.subject
        mime.set_content(message.text)
        if message.html is not None:
            mime.add_alternative(message.html, subtype="html")
        return mime

    async def send(self, message: EmailMessage) -> None:
        mime = self.build_mime_message(message)
        try:
            await aiosmtplib.send(
                mime,
                hostname=self._config.host,
                port=self._config.port,
                username=self._config.username,
                password=self._config.password,
                use_tls=self._config.use_tls,
                start_tls=self._config.start_tls,
                timeout=self._config.timeout_seconds,
            )
        except (aiosmtplib.SMTPException, OSError) as exc:
            raise EmailDeliveryError(
                f"Failed to send email to {message.to} via "
                f"{self._config.host}:{self._config.port}"
            ) from exc


class InMemoryEmailSender(EmailSender):
    """Records outbound emails in memory so tests never need a mail server."""

    def __init__(self) -> None:
        self._sent: list[EmailMessage] = []

    async def send(self, message: EmailMessage) -> None:
        self._sent.append(message)

    @property
    def sent(self) -> tuple[EmailMessage, ...]:
        return tuple(self._sent)

    def sent_to(self, recipient: str) -> tuple[EmailMessage, ...]:
        target = recipient.strip().lower()
        return tuple(m for m in self._sent if m.to.lower() == target)

    def clear(self) -> None:
        self._sent.clear()


def build_email_sender(settings: Settings) -> SmtpEmailSender:
    """Build the runtime SMTP sender from application settings."""
    username = settings.smtp_username.strip() or None
    password = settings.smtp_password.strip() or None
    config = SmtpConfig(
        host=settings.smtp_host,
        port=settings.smtp_port,
        from_address=settings.smtp_from,
        username=username,
        password=password,
        use_tls=settings.smtp_use_tls,
        start_tls=settings.smtp_start_tls,
    )
    return SmtpEmailSender(config)
