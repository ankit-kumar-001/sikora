import unittest

from app.services.matcher import find_matches


class MatcherTests(unittest.TestCase):
    def test_complementary_skills_rank_first(self):
        current_user = {
            "id": "1",
            "name": "Asha",
            "bio": "Web learner",
            "skills": [
                {"name": "JavaScript", "type": "teach"},
                {"name": "Spanish", "type": "learn"},
            ],
        }
        candidates = [
            {
                "id": "2",
                "name": "Mateo",
                "bio": "Language learner",
                "skills": [
                    {"name": "Spanish", "type": "teach"},
                    {"name": "JavaScript", "type": "learn"},
                ],
            },
            {
                "id": "3",
                "name": "Rina",
                "bio": "Photographer",
                "skills": [
                    {"name": "Photography", "type": "teach"},
                ],
            },
        ]

        result = find_matches(current_user, candidates)

        self.assertEqual(result["matches"][0]["name"], "Mateo")
        self.assertGreater(result["matches"][0]["score"], result["matches"][1]["score"])

    def test_empty_candidates_returns_empty_list(self):
        current_user = {
            "id": "1",
            "name": "Asha",
            "bio": "",
            "skills": [],
        }

        self.assertEqual(find_matches(current_user, []), {"matches": []})

    def test_limit_is_respected(self):
        current_user = {
            "id": "1",
            "name": "Asha",
            "bio": "",
            "skills": [],
        }
        candidates = [
            {"id": str(index), "name": f"User {index}", "bio": "", "skills": []}
            for index in range(2, 30)
        ]

        result = find_matches(current_user, candidates, limit=3)

        self.assertEqual(len(result["matches"]), 3)

    def test_scores_stay_between_zero_and_one_hundred(self):
        current_user = {
            "id": "1",
            "name": "Asha",
            "bio": "Python developer",
            "skills": [{"name": "Python", "type": "teach"}],
        }
        candidates = [{
            "id": "2",
            "name": "Dev",
            "bio": "Python developer",
            "skills": [{"name": "Python", "type": "learn"}],
        }]

        score = find_matches(current_user, candidates)["matches"][0]["score"]

        self.assertGreaterEqual(score, 0)
        self.assertLessEqual(score, 100)


if __name__ == "__main__":
    unittest.main()
