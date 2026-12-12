"""Configuration de l'API, lue depuis les variables d'environnement et le fichier `.env`.

Aucun secret n'est écrit dans le code (ENF-02) : `SECRET_KEY` et `DATABASE_URL` n'ont pas de
valeur par défaut, l'application refuse donc de démarrer s'ils sont absents.
"""

import re
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# api/app/core/config.py -> parents[3] = racine du dépôt, où se trouve le `.env` partagé.
REPO_ROOT = Path(__file__).resolve().parents[3]

# Valeurs d'exemple de `.env.example` qui ne doivent jamais servir en production.
_PLACEHOLDER_SECRETS = {"change-me", "changeme", "secret", ""}


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=REPO_ROOT / ".env",
        env_file_encoding="utf-8",
        extra="ignore",  # le `.env` contient aussi les variables du web, du mobile et du RAG
        # Une configuration refusée arrête le démarrage : le message d'erreur (journaux de l'hébergeur)
        # ne doit jamais recopier les valeurs reçues, qui comprennent les secrets.
        hide_input_in_errors=True,
    )

    app_env: Literal["development", "test", "production"] = "development"

    # SecretStr : la valeur n'apparaît jamais dans un `print(settings)` ni dans les journaux.
    secret_key: SecretStr
    database_url: SecretStr

    # Clé Fernet qui chiffre les secrets MFA en base (annexe D, A02 : clé hors de la BD).
    # Générer avec : python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
    mfa_encryption_key: SecretStr

    # --- Jetons (A-AUTH-02) ---
    # Le cahier exige un jeton d'accès de 15 minutes au plus : on l'impose ici.
    access_token_expire_minutes: int = Field(default=15, ge=1, le=15)
    refresh_token_expire_days: int = Field(default=7, ge=1, le=30)
    # Durée maximale d'une session, même si elle est rafraîchie sans arrêt (OWASP A07).
    session_max_days: int = Field(default=30, ge=1, le=90)
    # "strict" si le web et l'API partagent le même site; "none" s'ils sont sur deux domaines
    # différents en production (le cookie reste alors httpOnly + Secure).
    refresh_cookie_samesite: Literal["strict", "lax", "none"] = "strict"

    # --- Jetons à usage unique ---
    email_verification_expire_hours: int = 24
    password_reset_expire_minutes: int = Field(default=30, ge=5, le=30)  # A-AUTH-04 : 30 min
    mfa_challenge_expire_minutes: int = 5

    # --- Verrouillage progressif (A-AUTH-07) ---
    login_max_failures: int = 5  # 5 échecs ...
    login_lockout_minutes: int = 15  # ... blocage de 15 min (doublé à chaque nouveau palier)

    # --- Limitation de débit par IP (ENF-05) ---
    rate_limit_enabled: bool = True

    # Version de la politique de confidentialité acceptée à l'inscription (A-AUTH-01, Loi 25).
    privacy_policy_version: str = "1.0"

    # Adresse de l'application web, utilisée dans les liens envoyés par courriel.
    web_base_url: str = "http://localhost:5173"

    # Origines autorisées par CORS, séparées par des virgules (ENF-03).
    cors_origins: str = "http://localhost:5173"

    # --- Courriels transactionnels (A-AUTH-01, A-AUTH-04) ---
    # console : affichés dans le terminal (développement seulement : ils contiennent des jetons);
    # memory : gardés en mémoire (tests); brevo : API HTTPS de Brevo (le SMTP sortant est bloqué
    # sur l'offre gratuite de Render); disabled : aucun envoi, journalisé sans jeton ni lien.
    # Non renseigné : console en développement, memory en test, disabled en production.
    email_backend: Literal["console", "memory", "brevo", "disabled"] | None = None
    email_from_address: str = ""  # expéditeur vérifié chez le fournisseur
    email_from_name: str = "Quincaillerie Laurentienne"
    brevo_api_key: SecretStr | None = None
    # Logo affiché en tête des courriels : URL PUBLIQUE d'une image PNG (les messageries bloquent le SVG,
    # et une adresse localhost est injoignable depuis Gmail). Vide : logo dessiné en HTML.
    email_logo_url: str = ""

    # --- Téléversement des images de produits (A-ADM-01) ---
    # disabled : téléversement refusé (503) tant qu'aucun stockage persistant n'est choisi;
    # memory : gardées en mémoire (tests seulement); cloudinary : API HTTPS de Cloudinary (ADR-009).
    # Le disque de Render est éphémère : il n'est jamais utilisé pour stocker des fichiers.
    # Non renseigné : memory en test, disabled ailleurs.
    image_storage_backend: Literal["disabled", "memory", "cloudinary"] | None = None
    cloudinary_cloud_name: str = ""
    cloudinary_api_key: SecretStr | None = None
    cloudinary_api_secret: SecretStr | None = None
    cloudinary_folder: str = "quincaillerie-laurentienne"
    image_max_bytes: int = Field(default=5 * 1024 * 1024, ge=10_000, le=10 * 1024 * 1024)
    image_max_dimension: int = Field(default=6000, ge=100, le=10_000)  # pixels, par côté

    # --- Adresse IP du client pour la limitation de débit (ENF-05) ---
    # Vide (défaut) : adresse de la connexion TCP; AUCUN en-tête de proxy n'est cru.
    # Sinon : nom d'UN en-tête écrit par un relais de confiance qui écrase la valeur envoyée par le
    # client (p. ex. « cf-connecting-ip » derrière Cloudflare). X-Forwarded-For est refusé : les
    # relais y AJOUTENT des adresses, si bien que sa première valeur peut être inventée par le client.
    client_ip_header: str = ""

    # --- Agent « Conseiller Laurentien » : RAG v1 (§7.1, ADR-011) ---
    # Vectorisation des documents et des questions (et générateur associé) — ADR-015 :
    #   "gemini"   : API Gemini Developer, offre GRATUITE (budget nul, §6.3) : choix retenu en production;
    #   "openai"   : API OpenAI, facultative et payante : jamais activée par défaut ni par bascule;
    #   "hashing"  : vectoriseur LOCAL déterministe (mots hachés), sans réseau : développement et tests
    #                seulement, interdit en production (non sémantique);
    #   "disabled" : RAG désactivé (défaut en production tant qu'aucune clé n'est fournie).
    # Par défaut : "hashing" en développement et en test, "disabled" en production.
    rag_embedding_backend: Literal["disabled", "hashing", "gemini", "openai"] | None = None
    # Clé de l'API Gemini : côté serveur seulement (tableau de bord de l'hébergeur), jamais dans un client.
    gemini_api_key: SecretStr | None = None
    gemini_chat_model: str = "gemini-3.6-flash"
    gemini_embedding_model: str = "gemini-embedding-001"
    openai_api_key: SecretStr | None = None
    openai_base_url: str = "https://api.openai.com/v1"
    openai_embedding_model: str = "text-embedding-3-small"
    stripe_secret_key: SecretStr | None = None
    stripe_webhook_secret: SecretStr | None = None
    stripe_publishable_key: str = ""

    # --- Connexion avec Google (A-AUTH-08) : désactivée tant que ces trois valeurs sont absentes ---
    google_client_id: str = ""
    google_client_secret: SecretStr | None = None
    google_redirect_uri: str = ""  # p. ex. https://<api>/api/v1/auth/google/callback

    rag_top_k: int = Field(default=5, ge=1, le=20)  # nombre de fragments récupérés (§7.1, étape 3)
    # Génération (§7.1, étape 4) : modèle de clavardage OpenAI, et similarité cosinus minimale d'un passage
    # pour qu'il serve de contexte (en dessous : « je ne sais pas » plutôt qu'une invention).
    openai_chat_model: str = "gpt-4o-mini"
    rag_min_score: float = Field(default=0.25, ge=0.0, le=1.0)

    @property
    def effective_email_backend(self) -> str:
        if self.email_backend is not None:
            return self.email_backend
        return {"development": "console", "test": "memory"}.get(self.app_env, "disabled")

    @property
    def effective_image_storage_backend(self) -> str:
        if self.image_storage_backend is not None:
            return self.image_storage_backend
        return "memory" if self.app_env == "test" else "disabled"

    @property
    def effective_rag_embedding_backend(self) -> str:
        if self.rag_embedding_backend is not None:
            return self.rag_embedding_backend
        return "disabled" if self.app_env == "production" else "hashing"

    @property
    def is_production(self) -> bool:
        return self.app_env == "production"

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @model_validator(mode="after")
    def _check_client_ip_header(self) -> "Settings":
        header = self.client_ip_header.strip().lower()
        if header and not re.fullmatch(r"[a-z0-9-]{1,64}", header):
            raise ValueError("CLIENT_IP_HEADER doit être un nom d'en-tête HTTP simple.")
        if header in {"x-forwarded-for", "forwarded"}:
            raise ValueError(
                "CLIENT_IP_HEADER ne peut pas être X-Forwarded-For ni Forwarded (valeurs falsifiables)."
            )
        self.client_ip_header = header
        return self

    @model_validator(mode="after")
    def _check_email_settings(self) -> "Settings":
        if self.effective_email_backend == "brevo":
            if self.brevo_api_key is None or not self.brevo_api_key.get_secret_value().strip():
                raise ValueError("BREVO_API_KEY est obligatoire avec EMAIL_BACKEND=brevo.")
            if "@" not in self.email_from_address:
                raise ValueError(
                    "EMAIL_FROM_ADDRESS (expéditeur vérifié) est obligatoire avec EMAIL_BACKEND=brevo."
                )
        return self

    @model_validator(mode="after")
    def _check_image_storage_settings(self) -> "Settings":
        if self.effective_image_storage_backend != "cloudinary":
            return self
        if not re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,63}", self.cloudinary_cloud_name.strip()):
            raise ValueError("CLOUDINARY_CLOUD_NAME est obligatoire (lettres minuscules, chiffres, - ou _).")
        for name in ("cloudinary_api_key", "cloudinary_api_secret"):
            value = getattr(self, name)
            if value is None or not value.get_secret_value().strip():
                raise ValueError(f"{name.upper()} est obligatoire avec IMAGE_STORAGE_BACKEND=cloudinary.")
        if not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", self.cloudinary_folder):
            raise ValueError("CLOUDINARY_FOLDER doit être un nom de dossier simple.")
        self.cloudinary_cloud_name = self.cloudinary_cloud_name.strip()
        return self

    @model_validator(mode="after")
    def _check_rag_settings(self) -> "Settings":
        if self.effective_rag_embedding_backend == "gemini":
            if self.gemini_api_key is None or not self.gemini_api_key.get_secret_value().strip():
                raise ValueError("GEMINI_API_KEY est obligatoire avec RAG_EMBEDDING_BACKEND=gemini.")
            for name in (self.gemini_chat_model, self.gemini_embedding_model):
                if not re.fullmatch(r"[a-z0-9][a-z0-9._-]{0,99}", name):
                    raise ValueError(
                        "Les noms de modèles Gemini doivent être simples (p. ex. gemini-3.6-flash)."
                    )
            return self
        if self.effective_rag_embedding_backend != "openai":
            return self
        if self.openai_api_key is None or not self.openai_api_key.get_secret_value().strip():
            raise ValueError("OPENAI_API_KEY est obligatoire avec RAG_EMBEDDING_BACKEND=openai.")
        if not re.fullmatch(
            r"https://[A-Za-z0-9.-]+(:[0-9]{1,5})?(/[A-Za-z0-9._/-]*)?", self.openai_base_url
        ):
            raise ValueError("OPENAI_BASE_URL doit être une adresse https simple.")
        if not re.fullmatch(r"[A-Za-z0-9._-]{1,100}", self.openai_embedding_model):
            raise ValueError("OPENAI_EMBEDDING_MODEL doit être un nom de modèle simple.")
        if not re.fullmatch(r"[A-Za-z0-9._-]{1,100}", self.openai_chat_model):
            raise ValueError("OPENAI_CHAT_MODEL doit être un nom de modèle simple.")
        self.openai_base_url = self.openai_base_url.rstrip("/")
        return self

    @model_validator(mode="after")
    def _check_stripe_settings(self) -> "Settings":
        secret = self.stripe_secret_key.get_secret_value().strip() if self.stripe_secret_key else ""
        if secret and not secret.startswith("sk_test_"):
            raise ValueError(
                "STRIPE_SECRET_KEY doit être une clé de TEST (sk_test_…) : paiements réels exclus."
            )
        if self.stripe_publishable_key and not self.stripe_publishable_key.startswith("pk_test_"):
            raise ValueError("STRIPE_PUBLISHABLE_KEY doit être une clé de TEST (pk_test_…).")
        hook = self.stripe_webhook_secret.get_secret_value().strip() if self.stripe_webhook_secret else ""
        if hook and not hook.startswith("whsec_"):
            raise ValueError("STRIPE_WEBHOOK_SECRET doit commencer par whsec_.")
        if not secret:
            self.stripe_secret_key = None
        if not hook:
            self.stripe_webhook_secret = None
        return self

    @property
    def payments_enabled(self) -> bool:
        return self.stripe_secret_key is not None and self.stripe_webhook_secret is not None

    @model_validator(mode="after")
    def _check_production_safety(self) -> "Settings":
        """Bloque le démarrage en production si la configuration n'est pas sécuritaire."""
        if not self.is_production:
            return self
        if self.effective_email_backend in {"console", "memory"}:
            raise ValueError(
                "EMAIL_BACKEND console/memory interdit en production (jetons dans les journaux)."
            )
        if self.effective_image_storage_backend == "memory":
            raise ValueError("IMAGE_STORAGE_BACKEND=memory interdit en production (images perdues).")
        if self.effective_rag_embedding_backend == "hashing":
            raise ValueError("RAG_EMBEDDING_BACKEND=hashing interdit en production (non sémantique).")
        key = self.secret_key.get_secret_value()
        if key.lower() in _PLACEHOLDER_SECRETS or len(key) < 32:
            raise ValueError("SECRET_KEY doit être une valeur aléatoire d'au moins 32 caractères.")
        if "*" in self.cors_origin_list:
            raise ValueError("CORS_ORIGINS ne doit pas contenir '*' en production.")
        if not self.rate_limit_enabled:
            raise ValueError("La limitation de débit ne peut pas être désactivée en production.")
        return self


@lru_cache
def get_settings() -> Settings:
    """Charge la configuration une seule fois, puis la réutilise."""
    return Settings()
