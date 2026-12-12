"""Envoi des courriels de l'authentification (A-AUTH-01, A-AUTH-04).

Modes (`EMAIL_BACKEND`, voir app/core/config.py) :
- `console` : affichés dans le terminal (développement seulement);
- `memory` : gardés dans `outbox` (tests);
- `brevo` : API HTTPS transactionnelle de Brevo (le SMTP sortant est bloqué sur l'offre gratuite de
  Render; une API HTTPS fonctionne);
- `disabled` : aucun envoi (défaut en production sans fournisseur).

Robustesse : un envoi raté ne lève JAMAIS d'exception. Ces fonctions s'exécutent dans des tâches
d'arrière-plan, après la réponse HTTP : une exception y coupait la connexion. L'échec est journalisé.

Confidentialité (ENF-13) : les liens contiennent un jeton secret. Les journaux ne contiennent jamais
le lien, le jeton, le corps du message ni l'adresse du destinataire : seulement le modèle et la cause.
"""

import html
import json
import logging
import urllib.error
import urllib.request
from dataclasses import dataclass

from app.core.config import get_settings

logger = logging.getLogger("app.email")

BREVO_API_URL = "https://api.brevo.com/v3/smtp/email"
SEND_TIMEOUT_SECONDS = 10

BRAND_GREEN = "#1E4D3B"
INK = "#16191A"
MUTED = "#5B6462"


class EmailDeliveryError(Exception):
    """Le fournisseur a refusé le message (cause sans donnée personnelle)."""


@dataclass(frozen=True)
class EmailMessage:
    to: str
    subject: str
    body: str  # version texte (toujours envoyée : lecteurs d'écran, messageries sans HTML)
    html: str = ""  # version HTML (logo, bouton, lien de secours)


outbox: list[EmailMessage] = []

# Chaque modèle : objet, titre, paragraphe d'introduction, libellé du bouton (None : pas de bouton)
# et note de bas de message. `{link}` n'apparaît que dans les modèles qui ont un bouton.
_TEXTS = {
    "verify": {
        "fr": {
            "subject": "Confirmez votre courriel",
            "title": "Bienvenue chez Quincaillerie Laurentienne!",
            "intro": (
                "Merci de votre inscription. Confirmez votre adresse courriel pour activer votre compte."
            ),
            "button": "Confirmer mon courriel",
            "note": "Ce lien est valide 24 h. Si vous n'avez pas créé de compte, ignorez ce message.",
        },
        "en": {
            "subject": "Confirm your email",
            "title": "Welcome to Quincaillerie Laurentienne!",
            "intro": "Thank you for signing up. Confirm your email address to activate your account.",
            "button": "Confirm my email",
            "note": "This link is valid for 24 h. If you did not create an account, ignore this message.",
        },
    },
    "already_registered": {
        "fr": {
            "subject": "Tentative d'inscription",
            "title": "Tentative d'inscription",
            "intro": (
                "Quelqu'un a essayé de créer un compte avec votre courriel. Si c'est vous, connectez-vous "
                "ou réinitialisez votre mot de passe."
            ),
            "button": None,
            "note": "Sinon, ignorez ce message : votre compte n'a pas été modifié.",
        },
        "en": {
            "subject": "Sign-up attempt",
            "title": "Sign-up attempt",
            "intro": (
                "Someone tried to create an account with your email. If it was you, sign in or reset "
                "your password."
            ),
            "button": None,
            "note": "Otherwise, you can ignore this message: your account was not changed.",
        },
    },
    "reset": {
        "fr": {
            "subject": "Réinitialisation du mot de passe",
            "title": "Réinitialisez votre mot de passe",
            "intro": (
                "Vous avez demandé à réinitialiser votre mot de passe. "
                "Choisissez-en un nouveau avec ce bouton."
            ),
            "button": "Choisir un nouveau mot de passe",
            "note": (
                "Ce lien est valide 30 min et utilisable une seule fois. "
                "Si vous n'avez rien demandé, ignorez ce message."
            ),
        },
        "en": {
            "subject": "Password reset",
            "title": "Reset your password",
            "intro": "You asked to reset your password. Choose a new one with this button.",
            "button": "Choose a new password",
            "note": (
                "This link is valid for 30 min and can be used once. "
                "If you did not request this, ignore this message."
            ),
        },
    },
}

_FALLBACK = {
    "fr": "Le bouton ne fonctionne pas? Copiez ce lien dans votre navigateur :",
    "en": "Button not working? Copy this link into your browser:",
}
_FOOTER = {
    "fr": "Vous recevez ce courriel parce qu'une action a été faite avec votre adresse sur notre site.",
    "en": "You are receiving this email because an action was taken with your address on our site.",
}


def _render_text(texts: dict, language: str, link: str) -> str:
    parts = [texts["title"], "", texts["intro"]]
    if link:
        parts += ["", link]
    parts += ["", texts["note"]]
    return "\n".join(parts)


def _logo_html() -> str:
    logo_url = get_settings().email_logo_url.strip()
    if logo_url:
        return (
            f'<img src="{html.escape(logo_url)}" width="200" alt="Quincaillerie Laurentienne" '
            'style="display:block;border:0;width:200px;max-width:100%;height:auto;">'
        )
    # Sans URL publique : symbole du logo dessiné en HTML (le « L » et la montagne), puis le nom.
    # Aucune image à bloquer ni à héberger.
    triangle = (
        '<div style="display:inline-block;width:0;height:0;'
        "border-left:12px solid transparent;border-right:12px solid transparent;"
        f'border-bottom:21px solid {BRAND_GREEN};"></div>'
    )
    symbol = (
        '<table role="presentation" cellpadding="0" cellspacing="0" border="0" '
        'style="border-collapse:collapse;width:44px;height:44px;"><tr>'
        f'<td rowspan="2" style="width:10px;background:{BRAND_GREEN};font-size:0;">&nbsp;</td>'
        '<td style="width:34px;height:34px;vertical-align:bottom;text-align:left;'
        f'padding:0 0 4px 5px;font-size:0;line-height:0;">{triangle}</td></tr>'
        f'<tr><td style="height:10px;background:{BRAND_GREEN};font-size:0;line-height:0;">&nbsp;</td></tr>'
        "</table>"
    )
    return (
        '<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>'
        f'<td style="vertical-align:middle;">{symbol}</td>'
        '<td style="padding-left:14px;vertical-align:middle;font-family:Arial,Helvetica,sans-serif;'
        'line-height:1.1;">'
        f'<div style="font-size:13px;color:{INK};opacity:.85;letter-spacing:.3px;">Quincaillerie</div>'
        f'<div style="font-size:22px;font-weight:700;color:{INK};letter-spacing:-.4px;">Laurentienne</div>'
        "</td></tr></table>"
    )


def _render_html(texts: dict, language: str, link: str) -> str:
    esc = html.escape
    button = ""
    if link and texts["button"]:
        safe_link = esc(link, quote=True)
        button = (
            '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0;">'
            f'<tr><td style="border-radius:8px;background:{BRAND_GREEN};">'
            f'<a href="{safe_link}" target="_blank" style="display:inline-block;padding:14px 28px;'
            "font:600 16px Arial,Helvetica,sans-serif;color:#FFFFFF;"
            'text-decoration:none;border-radius:8px;">'
            f"{esc(texts['button'])}</a></td></tr></table>"
            f'<p style="margin:0 0 6px;font-size:13px;color:{MUTED};">{esc(_FALLBACK[language])}</p>'
            f'<p style="margin:0 0 24px;font-size:13px;word-break:break-all;">'
            f'<a href="{safe_link}" target="_blank" style="color:{BRAND_GREEN};">{esc(link)}</a></p>'
        )
    note_top = "0" if button else "20px"
    return f"""<!DOCTYPE html>
<html lang="{language}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{esc(texts["subject"])}</title></head>
<body style="margin:0;padding:0;background:#F3F4F2;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
 style="background:#F3F4F2;">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
 style="max-width:560px;background:#FFFFFF;border-radius:12px;border-top:4px solid {BRAND_GREEN};">
<tr><td style="padding:28px 32px 8px;">{_logo_html()}</td></tr>
<tr><td style="padding:16px 32px 8px;font-family:Arial,Helvetica,sans-serif;color:{INK};">
<h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;">{esc(texts["title"])}</h1>
<p style="margin:0;font-size:16px;line-height:1.5;">{esc(texts["intro"])}</p>
{button}
<p style="margin:{note_top} 0 0;font-size:14px;line-height:1.5;color:{MUTED};">{esc(texts["note"])}</p>
</td></tr>
<tr><td style="padding:24px 32px 28px;font-family:Arial,Helvetica,sans-serif;font-size:12px;color:{MUTED};">
<hr style="border:0;border-top:1px solid #E4E6E3;margin:0 0 16px;">
Quincaillerie Laurentienne<br>{esc(_FOOTER[language])}
</td></tr></table>
</td></tr></table>
</body></html>"""


def _send_with_brevo(message: EmailMessage) -> None:
    settings = get_settings()
    payload = {
        "sender": {"name": settings.email_from_name, "email": settings.email_from_address},
        "to": [{"email": message.to}],
        "subject": message.subject,
        "textContent": message.body,
    }
    if message.html:
        payload["htmlContent"] = message.html
    api_key = settings.brevo_api_key.get_secret_value() if settings.brevo_api_key else ""
    request = urllib.request.Request(  # noqa: S310 — URL https fixe, jamais fournie par l'utilisateur
        BREVO_API_URL,
        data=json.dumps(payload).encode("utf-8"),
        headers={"accept": "application/json", "content-type": "application/json", "api-key": api_key},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=SEND_TIMEOUT_SECONDS) as response:  # noqa: S310  # nosec B310
            status = response.status
    except urllib.error.HTTPError as exc:
        raise EmailDeliveryError(f"réponse HTTP {exc.code} du fournisseur") from None
    if status not in (200, 201, 202):
        raise EmailDeliveryError(f"réponse HTTP {status} du fournisseur")


def _deliver(template: str, message: EmailMessage) -> bool:
    """Envoie le message selon le mode configuré. Renvoie False si rien n'a été remis au fournisseur."""
    backend = get_settings().effective_email_backend
    try:
        if backend == "memory":
            outbox.append(message)
            return True
        if backend == "console":
            print(
                f"\n--- COURRIEL (dev) à {message.to} ---\n{message.subject}\n\n{message.body}\n---\n",
                flush=True,
            )
            return True
        if backend == "brevo":
            _send_with_brevo(message)
            return True
        logger.warning(
            "Courriel « %s » non envoyé : aucun fournisseur configuré (EMAIL_BACKEND=disabled).", template
        )
        return False
    except EmailDeliveryError as exc:
        logger.error("Échec de l'envoi du courriel « %s » : %s.", template, exc)
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        logger.error(
            "Échec de l'envoi du courriel « %s » : fournisseur injoignable (%s).",
            template,
            type(exc).__name__,
        )
    except Exception as exc:  # noqa: BLE001 — une tâche d'arrière-plan ne doit jamais couper la connexion
        logger.error("Échec inattendu de l'envoi du courriel « %s » (%s).", template, type(exc).__name__)
    return False


def _send(template: str, to: str, language: str, link: str = "") -> bool:
    language = language if language in _TEXTS[template] else "fr"
    texts = _TEXTS[template][language]
    message = EmailMessage(
        to=to,
        subject=texts["subject"],
        body=_render_text(texts, language, link),
        html=_render_html(texts, language, link),
    )
    return _deliver(template, message)


# Le jeton est placé après « # » : le navigateur ne l'envoie jamais au serveur web, il ne finit
# donc ni dans les journaux du serveur ni dans l'en-tête Referer. Le web le lit dans location.hash.
def send_verification_email(to: str, language: str, token: str) -> bool:
    return _send("verify", to, language, f"{get_settings().web_base_url}/verifier-courriel#token={token}")


def send_already_registered_email(to: str, language: str) -> bool:
    return _send("already_registered", to, language)


def send_password_reset_email(to: str, language: str, token: str) -> bool:
    return _send(
        "reset", to, language, f"{get_settings().web_base_url}/reinitialiser-mot-de-passe#token={token}"
    )
