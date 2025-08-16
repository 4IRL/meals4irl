from fastapi import FastAPI, HTTPException, Depends
from fastapi.middleware.cors import CORSMiddleware
from sqlmodel import SQLModel, Field, create_engine, Session, select
from typing import Optional, List
from datetime import datetime, date
from pydantic import BaseModel
import os

# Database Models
class MealBase(SQLModel):
    title: str
    type: str  # 'dairy', 'meat', 'veg', 'other'
    description: str
    ingredients: str  # JSON string or comma-separated
    instructions: str  # JSON string or step-by-step text
    last_assigned: Optional[date] = None

class Meal(MealBase, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

class MealCreate(MealBase):
    pass

class MealUpdate(SQLModel):
    title: Optional[str] = None
    type: Optional[str] = None
    description: Optional[str] = None
    ingredients: Optional[str] = None
    instructions: Optional[str] = None
    last_assigned: Optional[date] = None

class MealPlanAssignmentBase(SQLModel):
    day_of_week: str  # 'Monday', 'Tuesday', etc.
    meal_type: str    # 'Breakfast', 'Lunch', 'Dinner'
    meal_id: int
    week_start_date: date  # Starting Monday of the week

class MealPlanAssignment(MealPlanAssignmentBase, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    assigned_at: datetime = Field(default_factory=datetime.utcnow)

class MealPlanAssignmentCreate(MealPlanAssignmentBase):
    pass

# Response Models
class MealResponse(MealBase):
    id: int
    created_at: datetime
    updated_at: datetime

class MealPlanResponse(MealPlanAssignmentBase):
    id: int
    assigned_at: datetime
    meal: MealResponse

# Request Models
class AssignMealRequest(BaseModel):
    day: str  # 'Monday', 'Tuesday', etc.
    meal_type: str  # 'Breakfast', 'Lunch', 'Dinner'
    meal_id: int
    week_start_date: str  # ISO format date string

# Database setup
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./meal_planner.db")
engine = create_engine(DATABASE_URL, echo=True)

def create_db_and_tables():
    SQLModel.metadata.create_all(engine)

def get_session():
    with Session(engine) as session:
        yield session

# FastAPI app
app = FastAPI(title="Meal Planner API", version="1.0.0")

# CORS middleware for frontend connection
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://localhost:5173"],  # React dev servers
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("startup")
def on_startup():
    create_db_and_tables()

# Meal CRUD endpoints
@app.post("/api/meals/", response_model=MealResponse)
def create_meal(meal: MealCreate, session: Session = Depends(get_session)):
    db_meal = Meal.from_orm(meal)
    session.add(db_meal)
    session.commit()
    session.refresh(db_meal)
    return db_meal

@app.get("/api/meals/", response_model=List[MealResponse])
def get_meals(
    skip: int = 0, 
    limit: int = 100,
    order_by_last_assigned: bool = True,
    session: Session = Depends(get_session)
):
    query = select(Meal)
    
    if order_by_last_assigned:
        # Order by last_assigned ASC (oldest first), with NULLs first
        query = query.order_by(Meal.last_assigned.asc().nullsfirst())
    
    meals = session.exec(query.offset(skip).limit(limit)).all()
    return meals

@app.get("/api/meals/{meal_id}", response_model=MealResponse)
def get_meal(meal_id: int, session: Session = Depends(get_session)):
    meal = session.get(Meal, meal_id)
    if not meal:
        raise HTTPException(status_code=404, detail="Meal not found")
    return meal

@app.put("/api/meals/{meal_id}", response_model=MealResponse)
def update_meal(meal_id: int, meal_update: MealUpdate, session: Session = Depends(get_session)):
    meal = session.get(Meal, meal_id)
    if not meal:
        raise HTTPException(status_code=404, detail="Meal not found")
    
    meal_data = meal_update.dict(exclude_unset=True)
    meal_data["updated_at"] = datetime.utcnow()
    
    for key, value in meal_data.items():
        setattr(meal, key, value)
    
    session.add(meal)
    session.commit()
    session.refresh(meal)
    return meal

@app.delete("/api/meals/{meal_id}")
def delete_meal(meal_id: int, session: Session = Depends(get_session)):
    meal = session.get(Meal, meal_id)
    if not meal:
        raise HTTPException(status_code=404, detail="Meal not found")
    
    session.delete(meal)
    session.commit()
    return {"message": "Meal deleted successfully"}

# Meal Plan Assignment endpoints
@app.post("/api/meal-plan/assign", response_model=MealPlanResponse)
def assign_meal_to_slot(
    request: AssignMealRequest, 
    session: Session = Depends(get_session)
):
    """Assign a meal to a specific day and meal type slot"""
    
    # Verify the meal exists
    meal = session.get(Meal, request.meal_id)
    if not meal:
        raise HTTPException(status_code=404, detail="Meal not found")
    
    # Parse the week start date
    try:
        week_start = datetime.fromisoformat(request.week_start_date).date()
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date format")
    
    # Check if there's already an assignment for this slot
    existing_assignment = session.exec(
        select(MealPlanAssignment).where(
            MealPlanAssignment.day_of_week == request.day,
            MealPlanAssignment.meal_type == request.meal_type,
            MealPlanAssignment.week_start_date == week_start
        )
    ).first()
    
    if existing_assignment:
        # Update existing assignment
        existing_assignment.meal_id = request.meal_id
        existing_assignment.assigned_at = datetime.utcnow()
        session.add(existing_assignment)
    else:
        # Create new assignment
        assignment = MealPlanAssignment(
            day_of_week=request.day,
            meal_type=request.meal_type,
            meal_id=request.meal_id,
            week_start_date=week_start
        )
        session.add(assignment)
    
    # Update the meal's last_assigned date
    meal.last_assigned = date.today()
    meal.updated_at = datetime.utcnow()
    session.add(meal)
    
    session.commit()
    
    # Get the updated assignment with meal data
    assignment = session.exec(
        select(MealPlanAssignment).where(
            MealPlanAssignment.day_of_week == request.day,
            MealPlanAssignment.meal_type == request.meal_type,
            MealPlanAssignment.week_start_date == week_start
        )
    ).first()
    
    session.refresh(assignment)
    
    # Manually construct response with meal data
    response_data = {
        "id": assignment.id,
        "day_of_week": assignment.day_of_week,
        "meal_type": assignment.meal_type,
        "meal_id": assignment.meal_id,
        "week_start_date": assignment.week_start_date,
        "assigned_at": assignment.assigned_at,
        "meal": meal
    }
    
    return response_data

@app.get("/api/meal-plan/{week_start_date}", response_model=List[MealPlanResponse])
def get_meal_plan_for_week(
    week_start_date: str, 
    session: Session = Depends(get_session)
):
    """Get all meal assignments for a specific week"""
    
    try:
        week_start = datetime.fromisoformat(week_start_date).date()
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date format")
    
    # Query assignments with meals
    assignments = session.exec(
        select(MealPlanAssignment).where(
            MealPlanAssignment.week_start_date == week_start
        )
    ).all()
    
    # Build response with meal data
    response_data = []
    for assignment in assignments:
        meal = session.get(Meal, assignment.meal_id)
        response_data.append({
            "id": assignment.id,
            "day_of_week": assignment.day_of_week,
            "meal_type": assignment.meal_type,
            "meal_id": assignment.meal_id,
            "week_start_date": assignment.week_start_date,
            "assigned_at": assignment.assigned_at,
            "meal": meal
        })
    
    return response_data

@app.delete("/api/meal-plan/assignment/{assignment_id}")
def remove_meal_assignment(
    assignment_id: int, 
    session: Session = Depends(get_session)
):
    """Remove a meal assignment from a slot"""
    
    assignment = session.get(MealPlanAssignment, assignment_id)
    if not assignment:
        raise HTTPException(status_code=404, detail="Assignment not found")
    
    session.delete(assignment)
    session.commit()
    return {"message": "Assignment removed successfully"}

# Health check endpoint
@app.get("/health")
def health_check():
    return {"status": "healthy"}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)