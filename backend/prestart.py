import app 
from database import create_db_and_tables, get_session, instantiate_db_ingredients, instantiate_db_pantry, instantiate_db_recipes

def main():
    print("Creating database and tables...")
    create_db_and_tables()
    print("Populating with initial data...")
    session = get_session()
    instantiate_db_ingredients(session)
    instantiate_db_pantry(session)
    instantiate_db_recipes(session)
    print("Data successfully loaded.")

if __name__ == "__main__":
    main()
