import os
import tempfile
from pathlib import Path

import pytest

root = tempfile.TemporaryDirectory()
os.environ["DATABASE_URL"] = "sqlite:///" + (Path(root.name) / "tests.db").as_posix()
os.environ["BOLIFY_SECRET"] = "automated-tests-only"
from backend.models import Base, engine
from backend.security import attempts


@pytest.fixture(autouse=True)
def reset_tables():
    assert Path(engine.url.database).resolve().parent == Path(root.name).resolve()
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    attempts.clear()
    yield
    engine.dispose()
