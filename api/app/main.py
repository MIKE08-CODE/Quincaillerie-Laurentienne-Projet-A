"""Point d'entrée de l'API Quincaillerie Laurentienne.

Lancement local (depuis le dossier `api/`) : `uvicorn app.main:app --reload --port 8001`
Documentation interactive : http://localhost:8001/docs

Ce fichier assemble l'application : configuration, middlewares (CORS, en-têtes de sécurité),
format des erreurs, limitation de débit et routeurs. Il ne contient aucune logique métier.
"""

import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi.errors import RateLimitExceeded

from app.api.v1.routers import (
    admin_catalog,
    auth,
    cart,
    catalog,
    chat,
    checkout,
    orders,
    staff_inventory,
    webhooks,
)
