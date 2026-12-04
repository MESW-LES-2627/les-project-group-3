import pytest

from patas_backend.config import Settings
from patas_backend.services.email import (
    EmailMessage,
    InMemoryEmailSender,
    SmtpConfig,
    SmtpEmailSender,
    build_email_sender,
)


def test_email_message_trims_recipient_and_subject() -> None:
    msg = EmailMessage(
        to="  bruno@example.com ",
        subject="  Welcome to Patas  ",
        text="Hello Bruno!",
    )
    assert msg.to == "bruno@example.com"
    assert msg.subject == "Welcome to Patas"
    assert msg.html is None


@pytest.mark.parametrize(
    "bad_to",
    ["", "   ", "not-an-email", "@example.com", "bruno@", "a b@example.com"],
)
def test_email_message_rejects_invalid_recipient(bad_to: str) -> None:
    with pytest.raises(ValueError, match="to must be a valid email address"):
        EmailMessage(to=bad_to, subject="Hi", text="Body")


@pytest.mark.parametrize(
    ("to", "subject"),
    [
        ("a@b.com\r\nBcc: evil@x.com", "Hi"),
        ("a@b.com", "Hi\nBcc: evil@x.com"),
    ],
)
def test_email_message_rejects_header_injection(to: str, subject: str) -> None:
    with pytest.raises(ValueError, match="line breaks"):
        EmailMessage(to=to, subject=subject, text="Body")


def test_email_message_rejects_blank_subject_text_or_html() -> None:
    with pytest.raises(ValueError, match="subject"):
        EmailMessage(to="a@b.com", subject="   ", text="Body")
    with pytest.raises(ValueError, match="text"):
        EmailMessage(to="a@b.com", subject="Hi", text="   ")
    with pytest.raises(ValueError, match="html"):
        EmailMessage(to="a@b.com", subject="Hi", text="Body", html="   ")


def test_smtp_config_validates_invariants() -> None:
    with pytest.raises(ValueError, match="host"):
        SmtpConfig(host="  ", port=1025, from_address="Patas <a@b.com>")
    with pytest.raises(ValueError, match="port"):
        SmtpConfig(host="localhost", port=0, from_address="Patas <a@b.com>")
    with pytest.raises(ValueError, match="port"):
        SmtpConfig(host="localhost", port=65536, from_address="Patas <a@b.com>")
    with pytest.raises(ValueError, match="from_address"):
        SmtpConfig(host="localhost", port=1025, from_address="  ")
    with pytest.raises(ValueError, match="line breaks"):
        SmtpConfig(host="localhost", port=1025, from_address="a@b.com\r\nX: y")
    with pytest.raises(ValueError, match="cannot both be enabled"):
        SmtpConfig(
            host="smtp.example.com",
            port=587,
            from_address="a@b.com",
            use_tls=True,
            start_tls=True,
        )
    with pytest.raises(ValueError, match="timeout_seconds"):
        SmtpConfig(
            host="localhost",
            port=1025,
            from_address="a@b.com",
            timeout_seconds=0,
        )
    with pytest.raises(ValueError, match="set together"):
        SmtpConfig(
            host="smtp.example.com",
            port=587,
            from_address="a@b.com",
            username="user",
            password=None,
        )
    with pytest.raises(ValueError, match="set together"):
        SmtpConfig(
            host="smtp.example.com",
            port=587,
            from_address="a@b.com",
            username=None,
            password="secret",
        )


def test_smtp_sender_builds_plain_and_multipart_mime() -> None:
    config = SmtpConfig(
        host="mailpit", port=1025, from_address="Patas <no-reply@patas.local>"
    )
    sender = SmtpEmailSender(config)
    assert sender.config == config

    plain_mime = sender.build_mime_message(
        EmailMessage(to="ana@example.com", subject="Hello", text="Plain text")
    )
    assert plain_mime["From"] == "Patas <no-reply@patas.local>"
    assert plain_mime["To"] == "ana@example.com"
    assert plain_mime["Subject"] == "Hello"
    assert not plain_mime.is_multipart()
    assert "Plain text" in plain_mime.get_content()

    html_mime = sender.build_mime_message(
        EmailMessage(
            to="ana@example.com",
            subject="Hello",
            text="Plain text",
            html="<p>Rich HTML</p>",
        )
    )
    assert html_mime.is_multipart()
    parts = [part.get_content() for part in html_mime.iter_parts()]
    assert any("Plain text" in p for p in parts)
    assert any("<p>Rich HTML</p>" in p for p in parts)


async def test_in_memory_email_sender_records_filters_and_clears() -> None:
    sender = InMemoryEmailSender()
    first = EmailMessage(to="Bruno@example.com", subject="One", text="First")
    second = EmailMessage(to="ana@example.com", subject="Two", text="Second")

    await sender.send(first)
    await sender.send(second)

    assert sender.sent == (first, second)
    assert sender.sent_to("bruno@example.com") == (first,)
    assert sender.sent_to("nobody@example.com") == ()

    sender.clear()
    assert sender.sent == ()


def test_build_email_sender_maps_local_and_staging_settings() -> None:
    local_sender = build_email_sender(Settings(smtp_host="mailpit", smtp_port=1025))
    assert local_sender.config.host == "mailpit"
    assert local_sender.config.port == 1025
    assert local_sender.config.username is None
    assert local_sender.config.password is None
    assert local_sender.config.start_tls is False

    staging_sender = build_email_sender(
        Settings(
            smtp_host="smtp-relay.brevo.com",
            smtp_port=587,
            smtp_username="login@example.com",
            smtp_password="secret-smtp-key",
            smtp_from="Patas <staging@example.com>",
            smtp_start_tls=True,
        )
    )
    assert staging_sender.config.host == "smtp-relay.brevo.com"
    assert staging_sender.config.port == 587
    assert staging_sender.config.username == "login@example.com"
    assert staging_sender.config.password == "secret-smtp-key"
    assert staging_sender.config.start_tls is True
