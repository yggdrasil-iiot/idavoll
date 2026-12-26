"""The reports the viewer ships are what this checker writes for the example scene."""

import pytest

from checker.tests.make_examples import CASES, EXAMPLES, write_example


@pytest.mark.parametrize("case", CASES)
def test_the_example_report_is_current(tmp_path, case):
    assert write_example(case, tmp_path).read_bytes() == (EXAMPLES / f"{case}.json").read_bytes()
