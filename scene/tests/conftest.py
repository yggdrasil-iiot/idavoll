import pytest

from scene.author import author


@pytest.fixture(scope="session", autouse=True)
def parts():
    """The part files are not committed; the tests need them on disk."""
    author()
