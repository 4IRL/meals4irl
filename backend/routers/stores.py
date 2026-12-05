from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from database import get_session
from models.product import Product
from models.store import Store, StoreCreate, StorePublic, StoreUpdate
from routers._utils import apply_update

router = APIRouter(tags=["stores"])


@router.post("/store", response_model=StorePublic)
def create_store(*, session: Session = Depends(get_session), store: StoreCreate):
    db_store = Store.model_validate(store)
    try:
        session.add(db_store)
        session.commit()
        session.refresh(db_store)
        return db_store
    except IntegrityError:
        session.rollback()
        raise HTTPException(status_code=409, detail="Store already exists.")


@router.get("/stores/", response_model=list[StorePublic])
def read_stores(*, session: Session = Depends(get_session)):
    return session.exec(select(Store).order_by(Store.name)).all()


@router.get("/store/{store_id}", response_model=StorePublic)
def read_store(*, session: Session = Depends(get_session), store_id: int):
    store = session.get(Store, store_id)
    if not store:
        raise HTTPException(status_code=404, detail="Store not found.")
    return store


@router.put("/store/{store_id}", response_model=StorePublic)
def update_store(*, session: Session = Depends(get_session), store_id: int, store_data: StoreUpdate):
    store = session.get(Store, store_id)
    if not store:
        raise HTTPException(status_code=404, detail="Store not found.")
    apply_update(store, store_data)
    try:
        session.add(store)
        session.commit()
        session.refresh(store)
        return store
    except IntegrityError:
        session.rollback()
        raise HTTPException(status_code=409, detail="Store already exists.")


@router.delete("/store/{store_id}", response_model=StorePublic)
def delete_store(*, session: Session = Depends(get_session), store_id: int):
    store = session.get(Store, store_id)
    if not store:
        raise HTTPException(status_code=404, detail="Store not found.")
    product_count = session.exec(
        select(func.count()).select_from(Product).where(Product.store_id == store_id)
    ).one()
    if product_count:
        raise HTTPException(
            status_code=409,
            detail=f"Store is used by {product_count} product{'' if product_count == 1 else 's'}.",
        )
    session.delete(store)
    try:
        session.commit()
    except IntegrityError:
        # Race backstop: a Product could reference the store between the count and the commit.
        session.rollback()
        raise HTTPException(status_code=409, detail="Store is referenced by another resource.")
    return store
