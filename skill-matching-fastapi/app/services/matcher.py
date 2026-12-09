"""Small, dependency-free matching model for Sikora profiles."""

from __future__ import annotations

from collections import Counter
from math import log, sqrt
from typing import Any
import re


def _tokens(text: str) -> list[str]:
    return re.findall(r"[a-z0-9+#]+", text.lower())


def _profile_text(profile: dict[str, Any]) -> str:
    skills = profile.get("skills", [])
    teach = " ".join(skill["name"] for skill in skills if skill["type"] == "teach")
    learn = " ".join(skill["name"] for skill in skills if skill["type"] == "learn")
    return f"{profile.get('bio', '')} teaches {teach} learns {learn}"


def _tfidf_similarity(documents: list[str]) -> list[float]:
    """Return cosine similarity between document zero and every document."""
    tokenized = [_tokens(document) for document in documents]
    document_count = len(tokenized)
    frequencies = Counter(token for document in tokenized for token in set(document))

    def vector(document: list[str]) -> dict[str, float]:
        counts = Counter(document)
        return {
            token: count * (log((1 + document_count) / (1 + frequencies[token])) + 1)
            for token, count in counts.items()
        }

    vectors = [vector(document) for document in tokenized]
    target = vectors[0]
    target_norm = sqrt(sum(value * value for value in target.values())) or 1.0
    similarities = []
    for candidate in vectors:
        candidate_norm = sqrt(sum(value * value for value in candidate.values())) or 1.0
        dot_product = sum(value * candidate.get(token, 0.0) for token, value in target.items())
        similarities.append(dot_product / (target_norm * candidate_norm))
    return similarities


def _complementary_score(mine: list[dict[str, Any]], theirs: list[dict[str, Any]]) -> float:
    my_teach = {skill["name"].lower() for skill in mine if skill["type"] == "teach"}
    my_learn = {skill["name"].lower() for skill in mine if skill["type"] == "learn"}
    their_teach = {skill["name"].lower() for skill in theirs if skill["type"] == "teach"}
    their_learn = {skill["name"].lower() for skill in theirs if skill["type"] == "learn"}
    useful_links = len(my_learn & their_teach) + len(my_teach & their_learn)
    return useful_links / max(1, len(my_teach) + len(my_learn))


def find_matches(
    current_user: dict[str, Any],
    candidates: list[dict[str, Any]],
    limit: int = 8,
) -> dict[str, Any]:
    target_skills = current_user.get("skills", [])
    documents = [_profile_text(current_user)] + [
        _profile_text(candidate) for candidate in candidates
    ]
    similarities = _tfidf_similarity(documents)[1:] if candidates else []

    matches = []
    for user, similarity in zip(candidates, similarities):
        skills = user.get("skills", [])
        complementary = _complementary_score(target_skills, skills)
        score = round(min(1.0, 0.8 * complementary + 0.2 * similarity) * 100)
        matches.append({
            "userId": str(user["id"]),
            "name": user["name"],
            "bio": user.get("bio", ""),
            "score": score,
            "skills": skills,
        })

    matches.sort(key=lambda match: (-match["score"], match["name"].lower()))
    return {"matches": matches[: max(1, min(limit, 20))]}
