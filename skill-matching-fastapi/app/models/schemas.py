from pydantic import BaseModel, Field


class Skill(BaseModel):
    userId: str
    skillId: int
    type: str
    level: str
    name: str


class Profile(BaseModel):
    id: str
    name: str
    bio: str = ""
    skills: list[Skill]


class MatchRequest(BaseModel):
    currentUser: Profile
    candidates: list[Profile]
    limit: int = Field(default=8, ge=1, le=20)


class Match(BaseModel):
    userId: str
    name: str
    bio: str = ""
    score: int = Field(ge=0, le=100)
    skills: list[Skill]


class MatchesResponse(BaseModel):
    matches: list[Match]


class HealthResponse(BaseModel):
    status: str
