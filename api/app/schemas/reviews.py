"""Schémas des avis (A-CAT-05) et des suggestions (A-CAT-06)."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.models import ReviewStatus
from app.schemas.catalog import ProductSummary
from app.schemas.common import Page


class ReviewIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    rating: int = Field(strict=True, ge=1, le=5, description="Note de 1 à 5.")
    title: str = Field(min_length=3, max_length=120)
    body: str = Field(min_length=10, max_length=2000, description="Texte brut; aucun HTML n'est interprété.")
    language: Literal["fr", "en"] = "fr"


class ReviewOut(BaseModel):
    id: uuid.UUID
    rating: int
    title: str
    body: str
    language: str
    author: str = Field(description="Prénom et initiale du nom.")
    created_at: datetime


class SubmittedReviewOut(ReviewOut):
    status: ReviewStatus


class ReviewPage(Page[ReviewOut]):
    average_rating: float | None
    review_count: int


class ModerationReviewOut(ReviewOut):
    product_id: uuid.UUID
    sku: str
    status: ReviewStatus
    moderated_at: datetime | None


class RelatedProductOut(ProductSummary):
    support: int = Field(description="Nombre de commandes où les deux produits ont été achetés ensemble.")
