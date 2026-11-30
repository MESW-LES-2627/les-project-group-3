"""Make an existing user a platform admin, or a regular user again with --revoke.
The API cannot do this, on purpose (ADR 0030): only someone with access to the
database can. Usage, with the stack running:

    docker compose exec backend python scripts/make_admin.py [--revoke] <email>
"""

import argparse
import asyncio
import sys

from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from patas_backend.config import Settings
from patas_backend.services.users import UserNotFound, UserService


async def main(email: str, *, revoke: bool) -> int:
    engine = create_async_engine(Settings().database_url)
    service = UserService(async_sessionmaker(engine, expire_on_commit=False))
    try:
        if revoke:
            user = await service.revoke_platform_admin(email)
        else:
            user = await service.grant_platform_admin(email)
    except UserNotFound:
        print(
            f"No user with email {email}. They must sign in to the app once first.",
            file=sys.stderr,
        )
        return 1
    finally:
        await engine.dispose()
    if user.is_platform_admin:
        print(f"{user.email} is a platform admin.")
    else:
        print(f"{user.email} is no longer a platform admin.")
    return 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Grant or revoke platform admin.")
    parser.add_argument("email")
    parser.add_argument(
        "--revoke", action="store_true", help="make the user a regular user again"
    )
    args = parser.parse_args()
    sys.exit(asyncio.run(main(args.email, revoke=args.revoke)))
