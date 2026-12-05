"""Offline tests for the chemistry-aware handwriting corrector (no network needed).
Run:  python3 -I tests/test_formula_ai.py
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "api"))
from _chemcore import correct, is_plausible, parse_formula, plausibility  # noqa: E402
from formula import _gemini_formula_suggestions, _validated_ai_results  # noqa: E402


def top(*reads, n=1):
    cands = [{"text": r, "rank": i, "source": "t%d" % i} for i, r in enumerate(reads)]
    return [x["formula"] for x in correct(cands, online=False)["results"][:n]]


class FormulaAI(unittest.TestCase):
    def test_user_example(self):
        self.assertEqual(top("H3PN8"), ["H3PO4"])

    def test_zero_for_letter_o(self):
        for raw, want in [("H2S04", "H2SO4"), ("CaC03", "CaCO3"), ("HN03", "HNO3"), ("Fe203", "Fe2O3"),
                          ("KMn04", "KMnO4"), ("K2Cr207", "K2Cr2O7"), ("Ca(0H)2", "Ca(OH)2"),
                          ("Pb(N03)2", "Pb(NO3)2"), ("Na2S203", "Na2S2O3"), ("C2H50H", "C2H5OH"),
                          ("C6H1206", "C6H12O6"), ("NaHC03", "NaHCO3")]:
            self.assertEqual(top(raw), [want], raw)

    def test_i_for_l_and_hydrates(self):
        self.assertEqual(top("NaCI"), ["NaCl"])
        self.assertEqual(top("HCI"), ["HCl"])
        self.assertEqual(top("LiAIH4"), ["LiAlH4"])
        self.assertEqual(top("CuS04.5H20"), ["CuSO4·5H2O"])

    def test_two_readers_agree(self):
        self.assertEqual(top("H3PN8", "H3PO8"), ["H3PO4"])

    def test_correct_input_is_left_alone(self):
        for f in ["H2O", "NaCl", "H3PO4", "CO", "Co", "CH4", "NaOH", "Fe2O3", "Ca(OH)2", "NH4NO3"]:
            self.assertEqual(top(f), [f], f)

    def test_impossible_formulas_rejected(self):
        self.assertIsNone(plausibility("H3PN8"))
        self.assertFalse(is_plausible("H20"))
        self.assertEqual(parse_formula("Pb(NO3]2"), [])
        self.assertEqual(parse_formula("H2S04"), [])  # leading zero subscript

    def test_valid_formulas_pass(self):
        for f in ["H3PO4", "Fe3O4", "H2O2", "S8", "Na2S2O3", "C6H12O6", "NH4NO3", "K4Fe(CN)6"]:
            self.assertTrue(is_plausible(f), f)

    def test_invalid_carbon_formula_is_not_returned_as_valid(self):
        self.assertFalse(is_plausible("C9H1"))
        self.assertIsNone(plausibility("C9H1"))
        self.assertNotIn("C9H1", top("C9H1", n=6))

    def test_gemini_suggestions_are_locally_screened(self):
        accepted = _validated_ai_results(
            [{"formula": "H3PO4", "reason": "handwriting correction"}],
            [{"text": "H3PN8"}],
        )
        self.assertEqual([item["formula"] for item in accepted], ["H3PO4"])
        rejected = _validated_ai_results(
            [{"formula": "C9H1", "reason": "model output"}],
            [{"text": "C9H1"}],
        )
        self.assertEqual(rejected, [])

    def test_formula_ai_reports_disabled_without_server_key(self):
        previous = os.environ.pop("GEMINI_API_KEY", None)
        try:
            _, status, _ = _gemini_formula_suggestions([{"text": "H3PN8"}])
            self.assertEqual(status, "disabled")
        finally:
            if previous is not None:
                os.environ["GEMINI_API_KEY"] = previous

    def test_garbage_gives_nothing(self):
        self.assertEqual(correct([{"text": "XYZ"}], online=False)["results"], [])


if __name__ == "__main__":
    unittest.main(verbosity=1)
