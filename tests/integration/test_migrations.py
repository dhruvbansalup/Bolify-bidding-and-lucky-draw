"""Exercise both first-install and pre-Alembic upgrades on real SQLite files."""

import pytest
from sqlalchemy import inspect, text
from sqlalchemy.exc import IntegrityError

from backend.db import make_engine, upgrade


def test_adopt_legacy_database(tmp_path):
    db = make_engine("sqlite:///" + (tmp_path / "upgrade.db").as_posix())
    try:
        upgrade(db, "0001")
        with db.begin() as c:
            c.execute(
                text(
                    "INSERT INTO members (id, name, phone) VALUES (3, 'A', '1111111111'), (9, 'B', '2222222222')"
                )
            )
            c.execute(
                text(
                    """INSERT INTO auctions (token,pool,status) VALUES ('r','[9,3]','ACTIVE')"""
                )
            )
            c.execute(
                text(
                    """INSERT INTO member_groups (id,name,normalized,members) VALUES (1,'Group','group','[3,9]')"""
                )
            )
            c.execute(
                text(
                    "CREATE TABLE bids (id INTEGER PRIMARY KEY,token TEXT,member INTEGER,amount INTEGER,at FLOAT,key TEXT)"
                )
            )
            c.execute(text("INSERT INTO bids VALUES (1,'r',3,7500,42,'sample')"))
            c.execute(text("DELETE FROM schema_updates"))
            c.execute(text("DROP TABLE alembic_version"))
        upgrade(db)
        upgrade(db)
        with db.connect() as c:
            assert c.execute(
                text("SELECT member_id,slot FROM auction_members ORDER BY slot")
            ).all() == [(9, 1), (3, 2)]
            assert c.scalar(text("SELECT COUNT(*) FROM group_members")) == 2
            assert c.execute(text("SELECT member,amount FROM bid_ledger")).all() == [(3, 7500)]
            assert c.execute(text("PRAGMA foreign_key_check")).all() == []
            assert c.scalar(text("PRAGMA integrity_check")) == "ok"
            assert "pool" not in {col["name"] for col in inspect(c).get_columns("auctions")}
        with pytest.raises(IntegrityError), db.begin() as c:
            c.execute(
                text(
                    "INSERT INTO bid_ledger (token,member,amount,buffer) VALUES ('r',4,7600,0)"
                )
            )
    finally:
        db.dispose()
