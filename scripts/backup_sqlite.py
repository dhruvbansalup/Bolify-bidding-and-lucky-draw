"""Create a consistent SQLite snapshot without opening the source for writing."""

import argparse
import sqlite3
from contextlib import closing
from datetime import UTC, datetime
from pathlib import Path


def backup(source: Path, directory: Path) -> Path:
    uri = source.resolve(strict=True).as_uri() + "?mode=ro"
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    stamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%S%fZ")
    dest = directory / f"bolify-{stamp}.db"
    dest.touch(mode=0o600, exist_ok=False)
    try:
        with closing(sqlite3.connect(uri, uri=True)) as reader:
            with closing(sqlite3.connect(dest)) as writer:
                reader.backup(writer)
                if writer.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
                    raise RuntimeError("Backup failed integrity check")
                if writer.execute("PRAGMA foreign_key_check").fetchone():
                    raise RuntimeError("Backup contains a broken reference")
    except Exception:
        dest.unlink()
        raise
    return dest


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("--directory", type=Path, default=Path("backups"))
    args = parser.parse_args()
    print(backup(args.source, args.directory))
