from pathlib import Path

import pytest

from backend.config import Settings


def test_environment_precedes_local_defaults(tmp_path):
    (tmp_path / ".env").write_text(
        "BOLIFY_ENV=development\nSECURE_COOKIE=0\nDATABASE_URL=sqlite:///local.db\n",
        encoding="utf-8",
    )
    config = Settings.load(tmp_path, {"SECURE_COOKIE": "1", "BOLIFY_SECRET": "kept-private"})
    assert config.secure_cookie
    assert config.auto_migrate
    assert config.signing_key() == "kept-private"
    assert "kept-private" not in repr(config)
    assert Path(config.database_url.database) == tmp_path / "local.db"


def test_production_requires_explicit_settings(tmp_path):
    values = {"BOLIFY_ENV": "production"}
    with pytest.raises(ValueError, match="BOLIFY_SECRET"):
        Settings.load(tmp_path, values)
    values["BOLIFY_SECRET"] = "s" * 48
    with pytest.raises(ValueError, match="DATABASE_URL"):
        Settings.load(tmp_path, values)
    values["DATABASE_URL"] = "postgresql://example:private@db/bolify"
    cfg = Settings.load(tmp_path, values)
    assert cfg.database_url.drivername == "postgresql+psycopg"
    assert cfg.secure_cookie and not cfg.auto_migrate
    assert "private" not in repr(cfg)
    with pytest.raises(ValueError, match="secure"):
        Settings.load(tmp_path, {**values, "SECURE_COOKIE": "0"})
