from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from database import get_session
from models.meal_plan import MealPlan, MealPlanCreate, MealPlanPublic, MealPlanUpdate

router = APIRouter(tags=["meal_plans"])


@router.post("/meal_plan", response_model=MealPlanPublic)
def create_meal_plan(*, session: Session = Depends(get_session), meal_plan: MealPlanCreate):
    db_meal_plan = MealPlan.model_validate(meal_plan)
    try:
        session.add(db_meal_plan)
        session.commit()
        session.refresh(db_meal_plan)
        return db_meal_plan
    except IntegrityError:
        session.rollback()
        raise HTTPException(status_code=409, detail="Something went wrong with a POST meal_plan.")


@router.get("/meal_plans/", response_model=list[MealPlanPublic])
def read_meal_plans(
    *,
    start_date: date | None = Query(default=None),
    session: Session = Depends(get_session),
):
    stmt = select(MealPlan)
    if start_date:
        end_date = start_date + timedelta(days=7)
        stmt = stmt.where(MealPlan.date >= start_date).where(MealPlan.date < end_date)
    return session.exec(stmt).all()


@router.get("/meal_plan/{meal_plan_id}", response_model=MealPlanPublic)
def read_meal_plan(*, session: Session = Depends(get_session), meal_plan_id: int):
    meal_plan = session.get(MealPlan, meal_plan_id)
    if not meal_plan:
        raise HTTPException(status_code=404, detail="Meal plan not found.")
    return meal_plan


@router.put("/meal_plan/{meal_plan_id}", response_model=MealPlanPublic)
def update_meal_plan(
    *,
    session: Session = Depends(get_session),
    meal_plan_id: int,
    meal_plan_data: MealPlanUpdate,
):
    meal_plan = session.get(MealPlan, meal_plan_id)
    if not meal_plan:
        raise HTTPException(status_code=404, detail="Meal plan not found.")
    update_fields = meal_plan_data.model_dump(exclude_unset=True)
    for key, value in update_fields.items():
        setattr(meal_plan, key, value)
    try:
        session.add(meal_plan)
        session.commit()
        session.refresh(meal_plan)
        return meal_plan
    except IntegrityError:
        session.rollback()
        raise HTTPException(status_code=409, detail="Something went wrong with a PUT meal_plan.")


@router.delete("/meal_plan/{meal_plan_id}", response_model=MealPlanPublic)
def delete_meal_plan(*, session: Session = Depends(get_session), meal_plan_id: int):
    meal_plan = session.get(MealPlan, meal_plan_id)
    if not meal_plan:
        raise HTTPException(status_code=404, detail="Meal plan not found.")
    session.delete(meal_plan)
    session.commit()
    return meal_plan
