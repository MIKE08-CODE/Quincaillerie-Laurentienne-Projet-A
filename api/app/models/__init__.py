"""Registre des modèles SQLAlchemy.

Chaque nouveau modèle doit être importé ici : alembic/env.py importe ce paquet, et Alembic
ne détecte que les tables dont le modèle a été importé.
"""

from app.models.audit import AuditEvent
from app.models.auth_token import OneTimeToken, OneTimeTokenPurpose, RefreshToken
from app.models.catalog import Brand, Category, Product, ProductImage
from app.models.chat import ChatMessage, ChatSession
from app.models.consent import Consent, ConsentType
from app.models.inventory import PHYSICAL_MOVEMENT_TYPES, Inventory, StockMovement, StockMovementType
from app.models.order import Cart, CartItem, Order, OrderItem, OrderStatus, OrderStatusHistory, PaymentEvent
from app.models.promotion import PromoCode, PromoCodeRedemption, Promotion
from app.models.rag import DocumentChunk, RagDocument
from app.models.review import ProductReview, ReviewStatus
from app.models.stock_ops import (
    AdjustmentReason,
    OperationStatus,
    OrderReturn,
    OrderReturnLine,
    StockAdjustment,
    StockTransfer,
)
from app.models.store import StaffAssignment, Store
from app.models.user import STAFF_ROLES, User, UserRole

__all__ = [
    "AuditEvent",
    "AdjustmentReason",
    "OperationStatus",
    "OrderReturn",
    "OrderReturnLine",
    "StockAdjustment",
    "StockTransfer",
    "ProductReview",
    "ReviewStatus",
    "PHYSICAL_MOVEMENT_TYPES",
    "STAFF_ROLES",
    "Brand",
    "Cart",
    "CartItem",
    "Category",
    "ChatMessage",
    "ChatSession",
    "Consent",
    "ConsentType",
    "DocumentChunk",
    "Inventory",
    "OneTimeToken",
    "OneTimeTokenPurpose",
    "Order",
    "OrderItem",
    "OrderStatus",
    "OrderStatusHistory",
    "PaymentEvent",
    "Product",
    "ProductImage",
    "PromoCode",
    "PromoCodeRedemption",
    "Promotion",
    "RagDocument",
    "RefreshToken",
    "StaffAssignment",
    "StockMovement",
    "StockMovementType",
    "Store",
    "User",
    "UserRole",
]
