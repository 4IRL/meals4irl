import os
from contextlib import asynccontextmanager

from dotenv import load_dotenv
from fastapi import FastAPI
from sqlmodel import create_engine, select, Session, SQLModel

from backend.models.auxiliary import Ingredient 

# Load environment variables from .env file
load_dotenv()

# Access the DATABASE_URL
DATABASE_URL = os.getenv("DATABASE_URL", "")

connect_args = {"check_same_thread": False}
engine = create_engine(DATABASE_URL, echo=True, connect_args=connect_args)

def create_db_and_tables():
    SQLModel.metadata.create_all(engine)

app = FastAPI()

@asynccontextmanager
async def lifespan(app: FastAPI):
    create_db_and_tables()

@app.get("/")
def read_root():
    return {"Hello": "World"}

@app.post("/ingredient/")
def create_ingredient(ingredient: Ingredient):
    with Session(engine) as session:
        session.add(ingredient)
        session.commit()
        session.refresh(ingredient)
        return ingredient

@app.get("/ingredient/{ingredient_id}")
def read_ingredient():
    with Session(engine) as session:
        ingredients = session.exec(select(Ingredient)).all()
        return ingredients

def create_ingredients():
    with Session(engine) as session:
        ingredient_1 = Ingredient(name="strawberries", density=0.6, density_unit="g/mL", qualifiers="dried")
        ingredient_2 = Ingredient(name="prunes")
        ingredient_3 = Ingredient(name="nut", qualifiers="walnut")

        session.add(ingredient_1)
        session.add(ingredient_2)
        session.add(ingredient_3)

        session.commit()

# @app.get("/items/{item_id}")
# async def read_item(item_id):
#     return {"item_id": item_id}

# @app.get("/items/{item_id}")
# def read_item(item_id: int, q: Union[str, None] = None):
#     return {"item_id": item_id, "q": q}

# @app.get("/items/{item_id}")
# def read_item(item_id: int, q: str | None = None):
#     return {"item_id": item_id, "q": q}

# @app.put("/items/{item_id}")
# def update_item(item_id: int, item: Item):
#     return {"item_price": item.price, "item_id": item_id}

if __name__ == "__main__":
    create_db_and_tables()
    create_ingredients()