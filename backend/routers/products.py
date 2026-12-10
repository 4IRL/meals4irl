from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from database import get_session
from models.product import Product, ProductBarcodeMove, ProductCreate, ProductPublic, ProductUpdate
from routers._utils import apply_update, is_fk_violation

router = APIRouter(tags=["products"])


def _conflict_detail(product_barcode: str | None) -> str:
    # Duplicate barcode (UNIQUE). Name the barcode when there is one — it is by
    # far the common case in the scan flow.
    if product_barcode:
        return f"Product with barcode '{product_barcode}' already exists."
    return "Product already exists."


def _integrity_detail(exc: IntegrityError, product_barcode: str | None) -> str:
    # IntegrityError here means an orphan ingredient_id or store_id (FK; SQLite's
    # message does not say which) or a duplicate barcode (UNIQUE); inspect the
    # driver message to tell the two kinds apart.
    if is_fk_violation(exc):
        return "Referenced ingredient or store does not exist."
    return _conflict_detail(product_barcode)


@router.post("/product", response_model=ProductPublic)
def create_product(*, session: Session = Depends(get_session), product: ProductCreate):
    db_product = Product.model_validate(product)
    try:
        session.add(db_product)
        session.commit()
        session.refresh(db_product)
        return db_product
    except IntegrityError as exc:
        session.rollback()
        raise HTTPException(status_code=409, detail=_integrity_detail(exc, db_product.barcode))


@router.get("/products/", response_model=list[ProductPublic])
def read_products(*, session: Session = Depends(get_session)):
    return session.exec(select(Product)).all()


# Registered before `/product/{product_id}` so the literal segment is matched
# first (same ordering concern as `/recipe/draft` in routers/recipes.py).
@router.get("/product/by_barcode/{barcode}", response_model=ProductPublic)
def read_product_by_barcode(*, session: Session = Depends(get_session), barcode: str):
    product = session.exec(select(Product).where(Product.barcode == barcode)).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found.")
    return product


@router.get("/product/{product_id}", response_model=ProductPublic)
def read_product(*, session: Session = Depends(get_session), product_id: int):
    product = session.get(Product, product_id)
    if not product:
        raise HTTPException(status_code=404, detail="Product not found.")
    return product


@router.put("/product/{product_id}", response_model=ProductPublic)
def update_product(
    *,
    session: Session = Depends(get_session),
    product_id: int,
    product_data: ProductUpdate,
):
    product = session.get(Product, product_id)
    if not product:
        raise HTTPException(status_code=404, detail="Product not found.")
    apply_update(product, product_data)
    # Capture the applied barcode now: a failed commit expires the instance, and
    # product_data.barcode is None when the payload didn't set it.
    applied_barcode = product.barcode
    try:
        session.add(product)
        session.commit()
        session.refresh(product)
        return product
    except IntegrityError as exc:
        session.rollback()
        raise HTTPException(status_code=409, detail=_integrity_detail(exc, applied_barcode))


@router.post("/product/{product_id}/barcode", response_model=ProductPublic)
def move_barcode(
    *,
    session: Session = Depends(get_session),
    product_id: int,
    data: ProductBarcodeMove,
):
    product = session.get(Product, product_id)
    if not product:
        raise HTTPException(status_code=404, detail="Product not found.")
    owner = session.exec(select(Product).where(Product.barcode == data.barcode)).first()
    try:
        if owner is not None and owner.id != product.id:
            # Clear the previous owner and flush before the target takes the
            # barcode: SQLAlchemy orders UPDATEs by primary key, so without the
            # flush a lower-id target would hit UNIQUE(barcode) first.
            owner.barcode = None
            owner.format = None
            session.add(owner)
            session.flush()
        product.barcode = data.barcode
        product.format = data.format
        session.add(product)
        session.commit()
        session.refresh(product)
        return product
    except IntegrityError as exc:
        session.rollback()
        raise HTTPException(status_code=409, detail=_integrity_detail(exc, data.barcode))


@router.delete("/product/{product_id}", response_model=ProductPublic)
def delete_product(*, session: Session = Depends(get_session), product_id: int):
    product = session.get(Product, product_id)
    if not product:
        raise HTTPException(status_code=404, detail="Product not found.")
    session.delete(product)
    try:
        # PantryItem FKs into Product, so commit() raises IntegrityError when the
        # product is still referenced (mirrors the ingredient-delete precedent).
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(status_code=409, detail="Product is referenced by another resource.")
    return product
