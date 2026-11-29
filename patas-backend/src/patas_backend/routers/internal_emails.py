import hmac
from typing import Annotated

from fastapi import APIRouter, Header, HTTPException, Request, status
from pydantic import BaseModel

from patas_backend.services.email import EmailDeliveryError, EmailMessage

router = APIRouter(prefix="/internal", tags=["internal"])


class SendEmailRequest(BaseModel):
    to: str
    subject: str
    text: str
    html: str | None = None


class SendEmailResponse(BaseModel):
    status: str = "sent"


@router.post(
    "/emails",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=SendEmailResponse,
)
async def send_internal_email(
    payload: SendEmailRequest,
    request: Request,
    x_internal_email_secret: Annotated[
        str | None, Header(alias="X-Internal-Email-Secret")
    ] = None,
) -> SendEmailResponse:
    expected = request.app.state.settings.internal_email_secret.strip()
    if not expected:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Internal email endpoint is not configured.",
        )
    if not x_internal_email_secret or not hmac.compare_digest(
        x_internal_email_secret, expected
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid internal email secret.",
        )

    try:
        message = EmailMessage(
            to=payload.to,
            subject=payload.subject,
            text=payload.text,
            html=payload.html,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    try:
        await request.app.state.email_sender.send(message)
    except EmailDeliveryError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not deliver email.",
        ) from exc

    return SendEmailResponse()
