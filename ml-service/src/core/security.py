"""Internal service authentication: only the backend (holding the shared key) may call /ml/*."""
import hmac

from fastapi import Depends, Header, HTTPException, status

from src.core.config import Settings, get_settings


def require_internal_key(
    x_internal_key: str | None = Header(default=None),
    settings: Settings = Depends(get_settings),
) -> None:
    # Constant-time comparison avoids leaking the key through response timing.
    if not x_internal_key or not hmac.compare_digest(x_internal_key, settings.ml_service_api_key):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or missing internal key")
