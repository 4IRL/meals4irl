"""Direct unit tests for models/_column_types.py's values_stored_enum error branches.

The happy paths (single-enum and multi-enum column types) are exercised
indirectly by every model that uses the helper; these tests pin the two
ValueError guards that nothing else reaches.
"""
from enum import Enum

import pytest

from models._column_types import values_stored_enum


class _FruitEnum(str, Enum):
    APPLE = "apple"
    PEAR = "pear"


class _CollidingEnum(str, Enum):
    # "apple" deliberately collides with _FruitEnum.APPLE's value.
    APPLE_VARIANT = "apple"
    PLUM = "plum"


def test_values_stored_enum_rejects_zero_enum_classes():
    with pytest.raises(ValueError, match="requires at least one enum class"):
        values_stored_enum()


def test_values_stored_enum_rejects_colliding_member_values():
    with pytest.raises(ValueError, match="overlapping member values"):
        values_stored_enum(_FruitEnum, _CollidingEnum)
