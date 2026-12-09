from fastapi import APIRouter

from app.models.schemas import HealthResponse, MatchRequest, MatchesResponse
from app.services.matcher import find_matches


router = APIRouter()


@router.get("/health", response_model=HealthResponse)
def health() -> dict[str, str]:
    return {"status": "ok"}


@router.post("/matches", response_model=MatchesResponse)
def matches(request: MatchRequest):
    return find_matches(
        request.currentUser.model_dump(),
        [candidate.model_dump() for candidate in request.candidates],
        request.limit,
    )
