import pytest

from scene.author import author
from scene.fetch import fetch


@pytest.fixture(scope="session", autouse=True)
def parts():
    """The part files are not committed; the tests need them on disk."""
    fetch()
    author()
