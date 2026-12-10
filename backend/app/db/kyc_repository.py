import uuid
from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert

from ..kyc.kyc import KYCApplicationCreate
from .db import SessionDep
from .models import KYCApplicationDB, UserDB


def create_user(session: SessionDep, user_id: str):
    user_db = UserDB(id=uuid.UUID(user_id))
    session.add(user_db)
    session.commit()
    session.refresh(user_db)
    return user_db


def create_kyc_application(
    session: SessionDep,
    kyc: KYCApplicationCreate,
    user_id: uuid.UUID,
    challenge_id: uuid.UUID,
    wallet_signature: str,
):
    # Ensure the user exists in the database before creating the KYC application
    session.execute(insert(UserDB).values(id=user_id).on_conflict_do_nothing())
    session.execute(select(UserDB.id).where(UserDB.id == user_id).with_for_update())
    latest_version = session.scalar(
        select(func.max(KYCApplicationDB.version)).where(
            KYCApplicationDB.user_id == user_id
        )
    )
    kyc_db = KYCApplicationDB(
        **kyc.model_dump(),
        submittedAt=datetime.now(UTC),
        user_id=user_id,
        version=1 if latest_version is None else latest_version + 1,
    )
    session.add(kyc_db)
    session.commit()
    session.refresh(kyc_db)
    return kyc_db


def get_all_applications_db(session: SessionDep):
    kyc_applications = session.scalars(select(KYCApplicationDB)).all()
    return kyc_applications


def get_latest_application_by_user_db(
    session: SessionDep, user_id: uuid.UUID, blockchain_address: str | None = None
):
    stmt = select(KYCApplicationDB).where(KYCApplicationDB.user_id == user_id)
    if blockchain_address is not None:
        stmt = stmt.where(
            func.lower(KYCApplicationDB.blockchainAddress) == blockchain_address.lower()
        )
    stmt = stmt.order_by(KYCApplicationDB.version.desc()).limit(1)
    kyc_application = session.scalars(stmt).first()
    return kyc_application


def get_applications_by_user_db(session: SessionDep, user_id: uuid.UUID):
    stmt = (
        select(KYCApplicationDB)
        .where(KYCApplicationDB.user_id == user_id)
        .order_by(KYCApplicationDB.version.desc())
    )
    return session.scalars(stmt).all()


def get_single_application_db(session: SessionDep, blockchain_address: str):
    stmt = (
        select(KYCApplicationDB)
        .where(
            func.lower(KYCApplicationDB.blockchainAddress) == blockchain_address.lower()
        )
        .order_by(KYCApplicationDB.id.desc())
        .limit(1)
    )
    return session.scalars(stmt).first()


def get_all_applications_count_db(session: SessionDep):
    total_applications = session.scalar(
        select(func.count("*")).select_from(KYCApplicationDB)
    )
    return total_applications
