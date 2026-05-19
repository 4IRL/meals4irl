from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from database import get_session
from models.user import User, UserCreate, UserPublic, UserUpdate
from routers._utils import apply_update

router = APIRouter(tags=["users"])


@router.post("/user", response_model=UserPublic)
def create_user(*, session: Session = Depends(get_session), user: UserCreate):
    db_user = User.model_validate(user)
    try:
        session.add(db_user)
        session.commit()
        session.refresh(db_user)
        return db_user
    except IntegrityError:
        session.rollback()
        raise HTTPException(
            status_code=409,
            detail="User already exists.",
        )


@router.get("/users/", response_model=list[UserPublic])
def read_users(*, session: Session = Depends(get_session)):
    return session.exec(select(User)).all()


@router.get("/user/{user_id}", response_model=UserPublic)
def read_user(*, session: Session = Depends(get_session), user_id: int):
    user = session.get(User, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
    return user


@router.put("/user/{user_id}", response_model=UserPublic)
def update_user(
    *,
    session: Session = Depends(get_session),
    user_id: int,
    user_data: UserUpdate,
):
    user = session.get(User, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
    apply_update(user, user_data)
    try:
        session.add(user)
        session.commit()
        session.refresh(user)
        return user
    except IntegrityError:
        session.rollback()
        raise HTTPException(status_code=409, detail="User already exists.")


@router.delete("/user/{user_id}", response_model=UserPublic)
def delete_user(*, session: Session = Depends(get_session), user_id: int):
    user = session.get(User, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
    session.delete(user)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(status_code=409, detail="User is referenced by another resource.")
    return user
