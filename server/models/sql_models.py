# server/models/sql_models.py
from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import (
    DECIMAL,
    JSON,
    TIMESTAMP,
    BigInteger,
    Boolean,
    Column,
    Date,
    Enum,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import declarative_base, relationship

Base = declarative_base()


class BankAccount(Base):
    """
    Financial accounts from external sources (e.g., Stripe Financial Connections).

    BankAccount vs PaymentMethod:
    - BankAccount: The actual financial account (e.g., "Chase Checking 1234")
    - PaymentMethod: How a transaction was paid (derived from accounts + manual methods)
    - PaymentMethod.external_id soft-references BankAccount.id when type is bank/credit
    """

    __tablename__ = "bank_accounts"

    id = Column(String(255), primary_key=True)  # fca_xxx or account ID from source
    institution_name = Column(String(255), nullable=False)
    display_name = Column(String(255), nullable=False)
    last4 = Column(String(4), nullable=False)
    status = Column(String(50), nullable=False)
    can_relink = Column(Boolean, nullable=False, default=True)  # Whether inactive account can be relinked
    currency = Column(String(3), nullable=True)  # ISO 4217 currency code (e.g., 'usd', 'eur')
    latest_balance = Column(DECIMAL(12, 2), nullable=True)  # Most recent balance from Stripe in account currency
    balance_as_of = Column(TIMESTAMP(timezone=True), nullable=True)  # When Stripe calculated the balance
    created_at = Column(TIMESTAMP(timezone=True), default=lambda: datetime.now(UTC))
    updated_at = Column(
        TIMESTAMP(timezone=True),
        default=lambda: datetime.now(UTC),
        onupdate=lambda: datetime.now(UTC),
    )


class BankAccountBalance(Base):
    __tablename__ = "bank_account_balances"

    account_id = Column(String(255), ForeignKey("bank_accounts.id", ondelete="CASCADE"), primary_key=True)
    balance_date = Column(Date, primary_key=True)
    currency = Column(String(3), primary_key=True)
    amount_minor = Column(BigInteger, nullable=False)
    as_of = Column(TIMESTAMP(timezone=True), nullable=False)


class User(Base):
    __tablename__ = "users"

    id = Column(String(255), primary_key=True)  # user_xxx
    first_name = Column(String(255), nullable=False)
    last_name = Column(String(255), nullable=False)
    email = Column(String(255), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    created_at = Column(TIMESTAMP(timezone=True), default=lambda: datetime.now(UTC))
    updated_at = Column(
        TIMESTAMP(timezone=True),
        default=lambda: datetime.now(UTC),
        onupdate=lambda: datetime.now(UTC),
    )


class Category(Base):
    __tablename__ = "categories"

    id = Column(String(255), primary_key=True)  # cat_xxx
    user_id = Column(String(255), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(100), nullable=False)
    created_at = Column(TIMESTAMP(timezone=True), default=lambda: datetime.now(UTC))
    updated_at = Column(
        TIMESTAMP(timezone=True),
        default=lambda: datetime.now(UTC),
        onupdate=lambda: datetime.now(UTC),
    )

    # Relationships
    user = relationship("User", backref="categories")
    events = relationship("Event", back_populates="category")

    __table_args__ = (UniqueConstraint("user_id", "name", name="uq_user_category_name"),)


class PaymentMethod(Base):
    __tablename__ = "payment_methods"

    id = Column(String(255), primary_key=True)  # pm_xxx
    name = Column(String(100), nullable=False, unique=True)
    type = Column(
        Enum("bank", "credit", "venmo", "splitwise", "cash", name="payment_method_type"),
        nullable=False,
    )
    external_id = Column(String(255), nullable=True)  # Primary/current external ID
    aliases = Column(JSON, nullable=True)  # List of historical external IDs (e.g., old fca_ IDs)
    is_active = Column(Boolean, default=True)
    created_at = Column(TIMESTAMP(timezone=True), default=lambda: datetime.now(UTC))
    updated_at = Column(
        TIMESTAMP(timezone=True),
        default=lambda: datetime.now(UTC),
        onupdate=lambda: datetime.now(UTC),
    )


class Tag(Base):
    __tablename__ = "tags"

    id = Column(String(255), primary_key=True)  # tag_xxx
    user_id = Column(String(255), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(100), nullable=False)
    created_at = Column(TIMESTAMP(timezone=True), default=lambda: datetime.now(UTC))
    updated_at = Column(
        TIMESTAMP(timezone=True),
        default=lambda: datetime.now(UTC),
        onupdate=lambda: datetime.now(UTC),
    )

    # Relationships
    user = relationship("User")

    __table_args__ = (UniqueConstraint("user_id", "name", name="uq_user_tag_name"),)


class Transaction(Base):
    __tablename__ = "transactions"
    __table_args__ = (
        UniqueConstraint("source", "source_id", name="uq_transaction_source"),
        Index("ix_transactions_source_transaction_date", "source", "transaction_date"),
    )

    id = Column(String(255), primary_key=True)  # txn_xxx
    source = Column(
        Enum("venmo_api", "splitwise_api", "stripe_api", "manual", name="transaction_source"),
        nullable=False,
    )
    source_id = Column(String(255), nullable=False)
    source_data = Column(JSON().with_variant(JSONB, "postgresql"), nullable=False)  # JSONB for PostgreSQL, JSON for others
    transaction_date = Column(TIMESTAMP(timezone=True), nullable=False)
    imported_at = Column(TIMESTAMP(timezone=True), default=lambda: datetime.now(UTC))
    created_at = Column(TIMESTAMP(timezone=True), default=lambda: datetime.now(UTC))


class LineItem(Base):
    __tablename__ = "line_items"
    __table_args__ = (
        UniqueConstraint("transaction_id", name="uq_line_item_transaction"),
        Index("ix_line_items_payment_method_date", "payment_method_id", "date"),
    )

    id = Column(String(255), primary_key=True)  # li_xxx
    transaction_id = Column(String(255), ForeignKey("transactions.id", ondelete="CASCADE"), nullable=False, index=True)
    date = Column(TIMESTAMP(timezone=True), nullable=False, index=True)
    amount = Column(DECIMAL(12, 2), nullable=False)
    description = Column(Text, nullable=False)
    payment_method_id = Column(
        String(255),
        ForeignKey("payment_methods.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    responsible_party = Column(String(255), nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(TIMESTAMP(timezone=True), default=lambda: datetime.now(UTC))
    updated_at = Column(
        TIMESTAMP(timezone=True),
        default=lambda: datetime.now(UTC),
        onupdate=lambda: datetime.now(UTC),
    )

    # Relationships
    transaction = relationship("Transaction")
    payment_method = relationship("PaymentMethod")
    events = relationship("Event", secondary="event_line_items", back_populates="line_items")


class Event(Base):
    __tablename__ = "events"

    id = Column(String(255), primary_key=True)  # evt_xxx
    date = Column(TIMESTAMP(timezone=True), nullable=False, index=True)
    description = Column(Text, nullable=False)
    category_id = Column(String(255), ForeignKey("categories.id", ondelete="RESTRICT"), nullable=False, index=True)
    created_at = Column(TIMESTAMP(timezone=True), default=lambda: datetime.now(UTC))
    updated_at = Column(
        TIMESTAMP(timezone=True),
        default=lambda: datetime.now(UTC),
        onupdate=lambda: datetime.now(UTC),
    )

    # Relationships
    category = relationship("Category", back_populates="events")
    line_items = relationship("LineItem", secondary="event_line_items", back_populates="events")
    tags = relationship("Tag", secondary="event_tags")

    links = relationship("EventLineItem", viewonly=True)

    @property
    def excluded_line_item_ids(self) -> list[str]:
        return [link.line_item_id for link in self.links if link.exclude_from_total]

    @property
    def total_amount(self) -> Decimal:
        excluded = set(self.excluded_line_item_ids)
        return sum((li.amount for li in self.line_items if li.id not in excluded), Decimal("0.00"))


class EventLineItem(Base):
    __tablename__ = "event_line_items"
    __table_args__ = (UniqueConstraint("event_id", "line_item_id", name="uq_event_line_item"),)

    exclude_from_total = Column(Boolean, nullable=False, default=False, server_default="false")
    id = Column(String(255), primary_key=True)  # eli_xxx
    event_id = Column(String(255), ForeignKey("events.id", ondelete="CASCADE"), nullable=False, index=True)
    line_item_id = Column(String(255), ForeignKey("line_items.id", ondelete="CASCADE"), nullable=False, index=True)
    created_at = Column(TIMESTAMP(timezone=True), default=lambda: datetime.now(UTC))


class EventTag(Base):
    __tablename__ = "event_tags"
    __table_args__ = (UniqueConstraint("event_id", "tag_id", name="uq_event_tag"),)

    id = Column(String(255), primary_key=True)  # etag_xxx
    event_id = Column(String(255), ForeignKey("events.id", ondelete="CASCADE"), nullable=False, index=True)
    tag_id = Column(String(255), ForeignKey("tags.id", ondelete="CASCADE"), nullable=False, index=True)
    created_at = Column(TIMESTAMP(timezone=True), default=lambda: datetime.now(UTC))


class EventHint(Base):
    """
    User-configurable rules for auto-filling event details.

    Each hint contains a CEL expression that is evaluated against line items.
    If the expression matches, the prefill_name and prefill_category are suggested.
    Hints are evaluated in display_order; first match wins.
    """

    __tablename__ = "event_hints"

    id = Column(String(255), primary_key=True)  # eh_xxx
    user_id = Column(String(255), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    name = Column(String(255), nullable=False)
    cel_expression = Column(Text, nullable=False)
    prefill_name = Column(String(255), nullable=False)
    prefill_category_id = Column(String(255), ForeignKey("categories.id", ondelete="SET NULL"), nullable=True)
    display_order = Column(Integer, nullable=False, default=0)
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(TIMESTAMP(timezone=True), default=lambda: datetime.now(UTC))
    updated_at = Column(
        TIMESTAMP(timezone=True),
        default=lambda: datetime.now(UTC),
        onupdate=lambda: datetime.now(UTC),
    )

    # Relationships
    user = relationship("User")
    prefill_category = relationship("Category")


class EventSuggestion(Base):
    """A materialized single-line-item event suggestion and its review state."""

    __tablename__ = "event_suggestions"
    __table_args__ = (UniqueConstraint("user_id", "line_item_id", name="uq_event_suggestion_user_line_item"),)

    id = Column(String(255), primary_key=True)  # es_xxx
    user_id = Column(String(255), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    line_item_id = Column(String(255), ForeignKey("line_items.id", ondelete="CASCADE"), nullable=False, index=True)
    event_hint_id = Column(String(255), ForeignKey("event_hints.id", ondelete="SET NULL"), nullable=True)
    suggested_name = Column(String(255), nullable=False)
    category_id = Column(String(255), ForeignKey("categories.id", ondelete="SET NULL"), nullable=True)
    source = Column(String(64), nullable=False, default="event_hint", server_default="event_hint")
    source_metadata = Column(JSON().with_variant(JSONB, "postgresql"), nullable=True)
    rejected_at = Column(TIMESTAMP(timezone=True), nullable=True)
    created_at = Column(TIMESTAMP(timezone=True), default=lambda: datetime.now(UTC))
    updated_at = Column(
        TIMESTAMP(timezone=True),
        default=lambda: datetime.now(UTC),
        onupdate=lambda: datetime.now(UTC),
    )

    user = relationship("User")
    line_item = relationship("LineItem")
    event_hint = relationship("EventHint")
    category = relationship("Category")


class FidelityImport(Base):
    """Normalized activity only. The original file can contain full account numbers."""

    __tablename__ = "fidelity_imports"

    account_id = Column(String(255), ForeignKey("bank_accounts.id", ondelete="CASCADE"), primary_key=True)
    activity = Column(JSON, nullable=False)


class Security(Base):
    __tablename__ = "securities"

    symbol = Column(String(12), primary_key=True)
    history_start = Column(Date, nullable=False)


class SecurityPrice(Base):
    __tablename__ = "security_prices"

    symbol = Column(String(12), ForeignKey("securities.symbol", ondelete="CASCADE"), primary_key=True)
    price_date = Column(Date, primary_key=True)
    close = Column(DECIMAL(22, 10), nullable=False)
    split_factor = Column(DECIMAL(22, 10), nullable=False)
