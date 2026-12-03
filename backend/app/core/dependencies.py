from typing import List, Callable
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.orm import Session
from jose import jwt, JWTError

from app.core.config import settings
from app.database.connection import get_db
from app.models.user import User, UserRole
from app.models.workshop import Workshop


security = HTTPBearer()


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
    db: Session = Depends(get_db)
) -> User:
    token = credentials.credentials

    try:
        payload = jwt.decode(
            token,
            settings.SECRET_KEY,
            algorithms=[settings.ALGORITHM]
        )
        token_type = payload.get("type", "access")
        if token_type not in ("access", None):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid token type."
            )
        user_id = payload.get("sub")
        if user_id is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid authentication token."
            )
    except JWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token."
        )

    user = db.query(User).filter(User.id == int(user_id)).first()

    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found."
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account is inactive."
        )

    return user


def require_roles(*allowed_roles: UserRole) -> Callable:
    """Enforce server-side role checks on protected endpoints."""
    def role_checker(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Access denied. Required role: {', '.join(r.value for r in allowed_roles)}."
            )
        return current_user
    return role_checker


def get_accessible_workshop_ids(db: Session, user: User) -> List[int]:
    """Return all workshop IDs the current user is authorized to access."""
    if user.role == UserRole.OWNER:
        rows = db.query(Workshop.id).filter(Workshop.owner_id == user.id).all()
        return [r[0] for r in rows]
    if user.role in (UserRole.MANAGER, UserRole.EMPLOYEE, UserRole.STAFF):
        return [user.workshop_id] if user.workshop_id else []
    return []


def verify_workshop_access(
    db: Session,
    user: User,
    workshop_id: int
) -> Workshop:
    """Strict branch-isolation check: ensures user owns or belongs to the workshop."""
    workshop = db.query(Workshop).filter(Workshop.id == workshop_id).first()
    if not workshop:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Workshop branch not found."
        )

    if user.role == UserRole.OWNER:
        if workshop.owner_id != user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Cross-owner branch access denied."
            )
        return workshop

    if user.role in (UserRole.MANAGER, UserRole.EMPLOYEE, UserRole.STAFF):
        if user.workshop_id != workshop_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Cross-branch access denied. You can only access your assigned branch."
            )
        return workshop

    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="You do not have branch management access."
    )
