"""Provision the single host from a private terminal, without web registration."""

import getpass
import sys
from secrets import compare_digest

from .db import db, initialize
from .models import Host
from .security import hash_password


def create_host(name: str, password: str):
    if not 1 <= len(name.strip()) <= 48 or len(password.strip()) < 15 or len(password) > 128:
        raise ValueError("Use a name of 1–48 characters and a password of 15–128 characters.")
    with db(True) as session:
        if session.get(Host, 1):
            raise ValueError("The host has already been created.")
        session.add(Host(id=1, name=name.strip(), password=hash_password(password), version=0))


def main():
    if not sys.stdin.isatty():
        raise SystemExit("Run this command in a private interactive terminal.")
    initialize()
    name = input("Host name: ")
    password = getpass.getpass("New password: ")
    verify = getpass.getpass("Repeat password: ")
    if not compare_digest(password.encode(), verify.encode()):
        raise SystemExit("Passwords did not match.")
    try:
        create_host(name, password)
    except ValueError as exc:
        raise SystemExit(str(exc)) from exc
    print("Host created. Sign in from the Bolify home page.")


if __name__ == "__main__":
    main()
