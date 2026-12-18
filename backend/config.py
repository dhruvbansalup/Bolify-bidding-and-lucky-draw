"""Read runtime configuration once, before creating the SQLAlchemy engine."""

import os
import secrets
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import dotenv_values
from sqlalchemy.engine import URL, make_url

ROOT = Path(__file__).resolve().parents[1]


def parse_bool(name: str, value: str) -> bool:
    if value.lower() in {"1", "yes", "true", "on"}:
        return True
    if value.lower() in {"0", "no", "false", "off"}:
        return False
    raise ValueError(f"{name} must be 1 or 0")


@dataclass(frozen=True)
class Settings:
    environment: str
    database_url: URL = field(repr=False)
    secret: str = field(repr=False)
    secure_cookie: bool
    auto_migrate: bool

    @classmethod
    def load(cls, root: Path = ROOT, overrides=None):
        env = os.environ if overrides is None else overrides
        local = dotenv_values(root / ".env", interpolate=False)
        values = {**{k: v for k, v in local.items() if v is not None}, **env}
        environment = values.get("BOLIFY_ENV", "development")
        if environment not in {"development", "test", "production"}:
            raise ValueError("Invalid BOLIFY_ENV")
        production = environment == "production"
        secret = values.get("BOLIFY_SECRET", "")
        if production and len(secret) < 32:
            raise ValueError(
                "Set a random BOLIFY_SECRET with at least 32 characters in production"
            )
        if production and not values.get("DATABASE_URL"):
            raise ValueError("Set DATABASE_URL in production")
        url = make_url(values.get("DATABASE_URL") or "sqlite:///bolify.db")
        if url.drivername == "postgresql":
            url = url.set(drivername="postgresql+psycopg")
        if url.get_backend_name() == "sqlite":
            name = url.database
            if name and name != ":memory:" and not Path(name).is_absolute():
                url = url.set(database=str((root / name).resolve()))
        elif url.get_backend_name() != "postgresql":
            raise ValueError("Use PostgreSQL or SQLite for DATABASE_URL")
        secure = parse_bool(
            "SECURE_COOKIE", values.get("SECURE_COOKIE", "1" if production else "0")
        )
        if production and not secure:
            raise ValueError("Production requires secure session cookies")
        migrate = parse_bool(
            "AUTO_MIGRATE", values.get("AUTO_MIGRATE", "0" if production else "1")
        )
        return cls(environment, url, secret, secure, migrate)

    def signing_key(self) -> str:
        if self.secret:
            return self.secret
        path = ROOT / ".bolify-key"
        try:
            fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
        except FileExistsError:
            key = path.read_text(encoding="utf-8").strip()
            if not key:
                raise ValueError("Empty .bolify-key")
            return key
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            key = secrets.token_urlsafe(48)
            handle.write(key)
        return key


settings = Settings.load()
