"""Reusable host groups. An auction always keeps an independent roster."""

from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select

from .models import Group, Member, db
from .security import authorize, check

router = APIRouter(prefix="/api/groups")


class GroupForm(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=56)
    members: list[int] = Field(min_length=1, max_length=200)


def valid_members(s, ids):
    pool = sorted(set(ids))
    check(
        len(pool) == len(ids)
        and len(s.scalars(select(Member.id).where(Member.id.in_(pool))).all())
        == len(pool),
        "Check the member list.",
        400,
    )
    return pool


def group_json(g):
    return dict(id=g.id, name=g.name, members=g.members)


def save(s, g, data):
    key = data.name.casefold()
    existing = s.scalar(select(Group).where(Group.normalized == key))
    check(
        not existing or existing.id == g.id, "That group name is already in use.", 409
    )
    g.name = data.name
    g.normalized = key
    g.members = valid_members(s, data.members)
    s.add(g)
    s.flush()
    return group_json(g)


@router.post("")
def create_group(data: GroupForm, req: Request):
    with db(True) as s:
        authorize(s, req, True)
        return save(s, Group(), data)


@router.post("/{gid}")
def edit_group(gid: int, data: GroupForm, req: Request):
    with db(True) as s:
        authorize(s, req, True)
        g = s.get(Group, gid, with_for_update=True)
        check(g, "Group not found.", 404)
        return save(s, g, data)


@router.post("/{gid}/delete")
def delete_group(gid: int, req: Request):
    with db(True) as s:
        authorize(s, req, True)
        g = s.get(Group, gid, with_for_update=True)
        check(g, "Group not found.", 404)
        s.delete(g)
        return {"ok": True}
