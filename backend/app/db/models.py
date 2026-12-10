import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, UniqueConstraint, Uuid, func
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class SQLBase(DeclarativeBase):
    pass


class UserDB(SQLBase):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), unique=True, primary_key=True
    )
    applications: Mapped[list["KYCApplicationDB"]] = relationship(back_populates="user")


class WalletChallengeDB(SQLBase):
    __tablename__ = "wallet_challenges"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True))
    wallet_address: Mapped[str] = mapped_column()
    submission_id: Mapped[str] = mapped_column()
    digest: Mapped[str] = mapped_column()
    message: Mapped[str] = mapped_column()
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    used_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class KYCApplicationDB(SQLBase):
    __tablename__ = "kyc_applications"
    __table_args__ = (
        UniqueConstraint("user_id", "version", name="uq_kyc_application_user_version"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    version: Mapped[int] = mapped_column()
    submissionId: Mapped[str] = mapped_column(unique=True)
    fullName: Mapped[str] = mapped_column()
    email: Mapped[str] = mapped_column()
    idFileHash: Mapped[str] = mapped_column()
    blockchainAddress: Mapped[str] = mapped_column()
    createdAt: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updatedAt: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=datetime.now,
    )
    submittedAt: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    expiringAt: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    user: Mapped["UserDB"] = relationship(back_populates="applications")

    def __repr__(self) -> str:
        return f"KYCApplication(id={self.id}, version={self.version}, fullName='{self.fullName}', email='{self.email}', idFileHash='{self.idFileHash}', createdAt='{self.createdAt}', updatedAt='{self.updatedAt}', submittedAt='{self.submittedAt}', expiringAt='{self.expiringAt}')"
