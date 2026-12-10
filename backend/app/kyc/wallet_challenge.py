import os
import secrets
import uuid
from datetime import UTC, datetime, timedelta

from eth_account import Account
from eth_account.messages import encode_defunct
from eth_keys.exceptions import BadSignature
from eth_utils.exceptions import ValidationError
from fastapi import HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import WALLET_CHALLENGE_CHAIN_ID, WALLET_CHALLENGE_DOMAIN
from ..db.models import WalletChallengeDB


class WalletChallengeRequest(BaseModel):
    wallet_address: str = Field(pattern=r"^0x[0-9a-fA-F]{40}$")
    submission_id: str = Field(
        pattern=r"^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$"
    )
    digest: str = Field(pattern=r"^0x[0-9a-fA-F]{64}$")


class WalletChallengeResponse(BaseModel):
    id: uuid.UUID
    message: str
    expires_at: datetime


def create_wallet_challenge(
    session: Session, user_id: uuid.UUID, request: WalletChallengeRequest
) -> WalletChallengeResponse:
    challenge_id = uuid.uuid4()
    expires_at = datetime.now(UTC) + timedelta(minutes=30)
    wallet_address = request.wallet_address.lower()
    digest = request.digest.lower()
    message = (
        "CryptoAction KYC submission wallet verification\n"
        f"Domain: {WALLET_CHALLENGE_DOMAIN}\n"
        f"Chain ID: {WALLET_CHALLENGE_CHAIN_ID}\n"
        f"User: {user_id}\n"
        f"Wallet: {wallet_address}\n"
        f"Submission: {request.submission_id}\n"
        f"Application digest: {digest}\n"
        f"Challenge: {challenge_id}\n"
        f"Nonce: {secrets.token_hex(32)}\n"
        f"Expires at: {expires_at.isoformat()}"
    )
    challenge = WalletChallengeDB(
        id=challenge_id,
        user_id=user_id,
        wallet_address=wallet_address,
        submission_id=request.submission_id,
        digest=digest,
        message=message,
        expires_at=expires_at,
    )
    session.add(challenge)
    session.commit()
    return WalletChallengeResponse(
        id=challenge_id, message=message, expires_at=expires_at
    )


def verify_wallet_challenge(
    session: Session,
    challenge_id: uuid.UUID,
    user_id: uuid.UUID,
    wallet_address: str,
    submission_id: str,
    signature: str,
    digest: str | None = None,
    commit: bool = False,
) -> None:
    challenge = session.get(
        WalletChallengeDB,
        challenge_id,
        with_for_update=True,
        execution_options={"populate_existing": True},
    )
    if (
        challenge is None
        or challenge.user_id != user_id
        or challenge.wallet_address != wallet_address.lower()
        or challenge.submission_id != submission_id
        or challenge.used_at is not None
        or (digest is not None and challenge.digest != digest.lower())
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid wallet challenge"
        )
    if challenge.expires_at <= datetime.now(UTC):
        raise HTTPException(
            status_code=status.HTTP_410_GONE, detail="Wallet challenge expired"
        )
    try:
        signer = Account.recover_message(
            encode_defunct(text=challenge.message),
            signature=bytes.fromhex(signature[2:]),
        )
    except (ValueError, ValidationError, BadSignature) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid wallet signature"
        ) from exc
    if signer.lower() != challenge.wallet_address:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid wallet signature"
        )
    challenge.used_at = datetime.now(UTC)
    session.add(challenge)
    if commit:
        session.commit()
