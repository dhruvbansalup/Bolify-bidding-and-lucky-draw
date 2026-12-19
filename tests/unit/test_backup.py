import sqlite3
from contextlib import closing

import pytest

from scripts.backup_sqlite import backup


def test_snapshot_stays_independent(tmp_path):
    source = tmp_path / "source.db"
    target = tmp_path / "snapshots"
    with pytest.raises(FileNotFoundError):
        backup(source, target)
    assert not source.exists()
    with closing(sqlite3.connect(source)) as db:
        db.execute("CREATE TABLE sample (n INTEGER)")
        db.execute("INSERT INTO sample VALUES (4)")
        db.commit()
        first = backup(source, target)
        db.execute("INSERT INTO sample VALUES (7)")
        db.commit()
        second = backup(source, target)
    assert first != second
    with closing(sqlite3.connect(first)) as snapshot:
        assert snapshot.execute("SELECT n FROM sample").fetchall() == [(4,)]
