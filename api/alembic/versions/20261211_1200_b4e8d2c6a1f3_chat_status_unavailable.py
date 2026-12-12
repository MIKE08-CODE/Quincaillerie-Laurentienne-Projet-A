"""Statut de message « unavailable » : quota ou panne du fournisseur d'IA (ADR-015)."""

from alembic import op

revision: str = "b4e8d2c6a1f3"
down_revision: str | None = "9c3d7a1e4f20"
branch_labels = None
depends_on = None

OLD = "status IN ('answered', 'insufficient', 'refused', 'safety', 'redirect')"
NEW = "status IN ('answered', 'insufficient', 'refused', 'safety', 'redirect', 'unavailable')"


def upgrade() -> None:
    op.drop_constraint(op.f("ck_chat_messages_status"), "chat_messages", type_="check")
    op.create_check_constraint(op.f("ck_chat_messages_status"), "chat_messages", NEW)


def downgrade() -> None:
    # Les messages « unavailable » deviennent « insufficient » (aucune réponse n'avait été donnée).
    op.execute("UPDATE chat_messages SET status = 'insufficient' WHERE status = 'unavailable'")
    op.drop_constraint(op.f("ck_chat_messages_status"), "chat_messages", type_="check")
    op.create_check_constraint(op.f("ck_chat_messages_status"), "chat_messages", OLD)
