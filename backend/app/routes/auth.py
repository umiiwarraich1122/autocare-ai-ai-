from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError

from app.database.connection import get_db
from app.models.user import User, UserRole
from app.models.workshop import Workshop
from app.schemas.user import (
    UserCreate,
    CustomerCreate,
    UserResponse,
    UserLogin,
    ForgotPasswordRequest,
    ResetPasswordRequest,
)
from app.core.security import (
    hash_password,
    verify_password,
    create_access_token,
    create_refresh_token,
    create_reset_token,
    decode_token,
)
from app.core.config import settings
from app.core.dependencies import get_current_user
from app.core.rate_limit import rate_limit_auth
from app.core.audit import log_audit_event


router = APIRouter(prefix="/auth", tags=["Authentication"])


class RefreshRequest(BaseModel):
    refresh_token: str


@router.post(
    "/register",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit_auth)],
)
def register_owner(
    user_data: UserCreate,
    request: Request,
    db: Session = Depends(get_db),
):
    email = str(user_data.email).lower().strip()

    existing_user = db.query(User).filter(User.email == email).first()
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    hashed_password = hash_password(user_data.password)

    new_user = User(
        full_name=user_data.full_name.strip(),
        workshop_name=user_data.workshop_name.strip(),
        email=email,
        phone=user_data.phone.strip(),
        hashed_password=hashed_password,
        role=UserRole.OWNER,
        is_active=True,
    )

    try:
        db.add(new_user)
        db.flush()

        # Automatically provision the owner's primary workshop branch
        primary_branch = Workshop(
            name=user_data.workshop_name.strip(),
            phone=user_data.phone.strip(),
            email=email,
            operating_hours="Mon-Sat 09:00 AM - 07:00 PM",
            owner_id=new_user.id,
            is_active=True,
        )
        db.add(primary_branch)
        db.flush()

        new_user.workshop_id = primary_branch.id

        log_audit_event(
            db,
            user_id=new_user.id,
            action="OWNER_REGISTERED",
            entity_type="user",
            entity_id=new_user.id,
            new_values={"email": email, "workshop": primary_branch.name},
            ip_address=request.client.host if request.client else None,
        )

        db.commit()
        db.refresh(new_user)
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This email is already registered.",
        )

    return new_user


@router.post(
    "/register-customer",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit_auth)],
)
def register_customer(
    customer_data: CustomerCreate,
    request: Request,
    db: Session = Depends(get_db),
):
    email = str(customer_data.email).lower().strip()

    if db.query(User).filter(User.email == email).first():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    workshop_label = "Customer Portal"
    if customer_data.workshop_id:
        branch = db.query(Workshop).filter(Workshop.id == customer_data.workshop_id).first()
        if not branch:
            raise HTTPException(status_code=404, detail="Selected workshop branch not found.")
        workshop_label = branch.name

    new_customer = User(
        full_name=customer_data.full_name.strip(),
        workshop_name=workshop_label,
        email=email,
        phone=customer_data.phone.strip(),
        hashed_password=hash_password(customer_data.password),
        role=UserRole.CUSTOMER,
        workshop_id=customer_data.workshop_id,
        is_active=True,
    )

    try:
        db.add(new_customer)
        db.flush()
        log_audit_event(
            db,
            user_id=new_customer.id,
            action="CUSTOMER_REGISTERED",
            entity_type="user",
            entity_id=new_customer.id,
            new_values={"email": email},
            ip_address=request.client.host if request.client else None,
        )
        db.commit()
        db.refresh(new_customer)
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="This email is already registered.")

    return new_customer


@router.post("/login", dependencies=[Depends(rate_limit_auth)])
def login_user(
    user_data: UserLogin,
    request: Request,
    db: Session = Depends(get_db),
):
    email = str(user_data.email).lower().strip()
    user = db.query(User).filter(User.email == email).first()

    if not user or not verify_password(user_data.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password.",
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account is inactive. Contact your workshop administrator.",
        )

    access_token_expires = timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    access_token = create_access_token(
        data={"sub": str(user.id), "role": user.role.value},
        expires_delta=access_token_expires,
    )
    refresh_token = create_refresh_token(data={"sub": str(user.id)})

    log_audit_event(
        db,
        user_id=user.id,
        action="USER_LOGIN",
        entity_type="user",
        entity_id=user.id,
        ip_address=request.client.host if request.client else None,
    )
    db.commit()

    return {
        "access_token": access_token,
        "refresh_token": refresh_token,
        "token_type": "bearer",
        "expires_in": settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        "user": {
            "id": user.id,
            "full_name": user.full_name,
            "workshop_name": user.workshop_name,
            "email": user.email,
            "phone": user.phone,
            "role": user.role.value,
            "workshop_id": user.workshop_id,
            "is_active": user.is_active,
        },
    }


@router.post("/refresh")
def refresh_access_token(payload_data: RefreshRequest, db: Session = Depends(get_db)):
    decoded = decode_token(payload_data.refresh_token)
    if not decoded or decoded.get("type") != "refresh":
        raise HTTPException(status_code=401, detail="Invalid or expired refresh token.")

    user = db.query(User).filter(User.id == int(decoded["sub"])).first()
    if not user or not user.is_active:
        raise HTTPException(status_code=401, detail="User account unavailable.")

    new_access = create_access_token(data={"sub": str(user.id), "role": user.role.value})
    return {
        "access_token": new_access,
        "token_type": "bearer",
        "expires_in": settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
    }


@router.post("/forgot-password", dependencies=[Depends(rate_limit_auth)])
def forgot_password(data: ForgotPasswordRequest, db: Session = Depends(get_db)):
    email = str(data.email).lower().strip()
    user = db.query(User).filter(User.email == email).first()
    response = {
        "message": "If an account exists with this email, password reset instructions have been issued."
    }
    if user and user.is_active:
        token = create_reset_token(email)
        response["reset_token"] = token
    return response


@router.post("/reset-password", dependencies=[Depends(rate_limit_auth)])
def reset_password(data: ResetPasswordRequest, db: Session = Depends(get_db)):
    decoded = decode_token(data.token)
    if not decoded or decoded.get("type") != "password_reset":
        raise HTTPException(status_code=400, detail="Invalid or expired password reset token.")

    email = decoded.get("sub")
    user = db.query(User).filter(User.email == email).first()
    if not user:
        raise HTTPException(status_code=404, detail="User account not found.")

    user.hashed_password = hash_password(data.new_password)
    log_audit_event(
        db,
        user_id=user.id,
        action="PASSWORD_RESET",
        entity_type="user",
        entity_id=user.id,
    )
    db.commit()
    return {"message": "Password has been reset successfully."}


@router.get("/me", response_model=UserResponse)
def get_my_profile(current_user: User = Depends(get_current_user)):
    return current_user
