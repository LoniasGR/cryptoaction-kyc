import uuid
from typing import Annotated

from fastapi import APIRouter, File, Form, HTTPException, UploadFile, status
from sqlalchemy.exc import IntegrityError

from ..auth.deps import adminDependency, is_user_admin, userDependency
from ..db.db import SessionDep
from ..db.kyc_repository import (
    create_kyc_application,
    get_all_applications_db,
    get_applications_by_user_db,
    get_latest_application_by_user_db,
    get_single_application_db,
)
from ..ipfs.client import add_file
from ..utils.patterns import blockchain_regex, uuid_regex, wallet_signature_regex
from .kyc import (
    KYCApplicationCreate,
    KYCApplicationSummary,
)
from .wallet_challenge import (
    WalletChallengeRequest,
    WalletChallengeResponse,
    create_wallet_challenge,
    verify_wallet_challenge,
)

router = APIRouter(prefix="/kyc", tags=["kyc"])


def _authenticated_user_id(user: dict) -> uuid.UUID:
    user_id = user.get("sub")
    if not isinstance(user_id, str) or not user_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="User ID not found"
        )
    try:
        return uuid.UUID(user_id)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid user ID"
        ) from exc


@router.post("/wallet-challenge", response_model=WalletChallengeResponse)
def request_wallet_challenge(
    request: WalletChallengeRequest, session: SessionDep, user: userDependency
):
    if is_user_admin(user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin users cannot create KYC applications",
        )
    return create_wallet_challenge(session, _authenticated_user_id(user), request)


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_kyc_application_route(
    session: SessionDep,
    user: userDependency,
    idFile: Annotated[UploadFile, File()],
    submissionId: Annotated[
        str,
        Form(pattern=uuid_regex),
    ],
    fullName: Annotated[str, Form()],
    email: Annotated[str, Form()],
    blockchainAddress: Annotated[str, Form(pattern=blockchain_regex)],
    challengeId: Annotated[uuid.UUID, Form()],
    walletSignature: Annotated[str, Form(pattern=wallet_signature_regex)],
):
    if is_user_admin(user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin users cannot create KYC applications",
        )

    user_id = _authenticated_user_id(user)

    # If this does not raise an error, we know the wallet challenge is valid
    verify_wallet_challenge(
        session,
        challengeId,
        user_id,
        blockchainAddress,
        submissionId,
        walletSignature,
        commit=False,
    )
    id_hash = await add_file(idFile.file.read())
    kyc = KYCApplicationCreate(
        submissionId=submissionId,
        fullName=fullName,
        email=email,
        idFileHash=id_hash,
        blockchainAddress=blockchainAddress,
    )
    try:
        return create_kyc_application(
            session, kyc, user_id, challengeId, walletSignature
        )
    except IntegrityError:
        session.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Could not create the application due to a database constraint",
        )


@router.get("", response_model=list[KYCApplicationSummary])
def get_kyc_applications(session: SessionDep, admin: adminDependency):
    apps = []
    for app in get_all_applications_db(session):
        kycBase = KYCApplicationCreate.model_validate({**app.__dict__})
        apps.append(
            KYCApplicationSummary.model_validate(
                {
                    **app.__dict__,
                    "digest": kycBase.create_digest(),
                }
            )
        )
    return apps


@router.get("/me", response_model=KYCApplicationSummary)
def get_my_kyc_application(
    session: SessionDep, user: userDependency, blockchain_address: str | None = None
):
    user_id = _authenticated_user_id(user)
    app = get_latest_application_by_user_db(session, user_id, blockchain_address)
    if app is None:
        raise HTTPException(status_code=404, detail="KYC application not found")
    kycBase = KYCApplicationCreate.model_validate({**app.__dict__})
    return KYCApplicationSummary.model_validate(
        {
            **app.__dict__,
            "digest": kycBase.create_digest(),
        }
    )


@router.get("/me/applications", response_model=list[KYCApplicationSummary])
def get_my_kyc_applications(session: SessionDep, user: userDependency):
    user_id = _authenticated_user_id(user)
    apps = get_applications_by_user_db(session, user_id)
    return [
        KYCApplicationSummary.model_validate(
            {
                **app.__dict__,
                "digest": KYCApplicationCreate.model_validate(
                    app.__dict__
                ).create_digest(),
            }
        )
        for app in apps
    ]


@router.get("/{blockchain_address}", response_model=KYCApplicationSummary)
def get_kyc_application(
    session: SessionDep, blockchain_address: str, user: adminDependency
):
    app = get_single_application_db(session, blockchain_address)
    if app is None:
        raise HTTPException(status_code=404, detail="KYC application not found")
    kycBase = KYCApplicationCreate.model_validate({**app.__dict__})
    return KYCApplicationSummary.model_validate(
        {
            **app.__dict__,
            "digest": kycBase.create_digest(),
        }
    )
