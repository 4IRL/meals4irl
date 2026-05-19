from app import needs_seed
from models.ingredient import Ingredient


def test_needs_seed_true_on_empty_database(session):
    assert needs_seed(session) is True


def test_needs_seed_false_after_seeding_an_ingredient(session):
    session.add(Ingredient(name="strawberries"))
    session.commit()
    assert needs_seed(session) is False


def test_needs_seed_true_after_adding_to_a_non_canary_table(session):
    # Only Ingredient is the canary; rows in other tables don't satisfy the predicate.
    # This guards against the seed sequence being reordered such that Ingredient
    # is no longer the first thing populated — if that happens, this test will fail loudly.
    from models.user import User
    session.add(User(name="Alice"))
    session.commit()
    assert needs_seed(session) is True
