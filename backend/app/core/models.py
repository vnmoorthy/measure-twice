"""Shared data models for Measure Twice."""
from __future__ import annotations

from typing import Any, Literal, Optional

from pydantic import BaseModel, Field

Kind = Literal["cup", "glass", "bottle", "ball", "box", "tower"]
Approach = Literal["left", "right", "front", "back"]
Distance = Literal["short", "medium", "long"]
Speed = Literal["gentle", "fast"]

KIND_RADIUS = {"cup": 0.042, "glass": 0.042, "bottle": 0.032, "ball": 0.035, "box": 0.045, "tower": 0.0225}
KIND_NOUN = {"cup": "cup", "glass": "drinking glass", "bottle": "bottle", "ball": "ball", "box": "box", "tower": "stacked block tower"}
DISTANCE_M = {"short": 0.08, "medium": 0.20, "long": 0.40}
DISTANCE_WORDS = {"short": "a short distance (about a hand's width)", "medium": "a medium distance (about two hand-widths)", "long": "a long distance (about half the table)"}
PUSH_SECONDS = {"gentle": 2.0, "fast": 0.8}

TABLE_W = 1.2
TABLE_D = 0.8


class SceneObject(BaseModel):
    id: str
    kind: Kind
    x: float
    y: float
    color: str = "red"
    levels: int = 5          # tower only
    fragile: bool = False

    @property
    def label(self) -> str:
        if self.kind == "tower":
            return f"{self.levels}-block tower"
        if self.kind == "glass":
            return "clear drinking glass"
        return f"{self.color} {KIND_NOUN[self.kind]}"


class Layout(BaseModel):
    objects: list[SceneObject]
    pusher_home: tuple[float, float] = (-0.50, -0.31)
    camera: dict[str, Any] = Field(default_factory=dict)

    def get(self, oid: str) -> SceneObject:
        for o in self.objects:
            if o.id == oid:
                return o
        raise KeyError(oid)


class ActionSpec(BaseModel):
    target: str
    approach: Approach
    distance: Distance = "medium"
    speed: Speed = "gentle"
    rationale: str = ""

    def key(self) -> str:
        return f"{self.target}:{self.approach}:{self.distance}:{self.speed}"


class ObjectOutcome(BaseModel):
    moved: bool = False
    toppled: bool = False
    off_table: bool = False
    displacement_cm: float = 0.0
    x: Optional[float] = None
    y: Optional[float] = None


class Outcome(BaseModel):
    objects: dict[str, ObjectOutcome]
    action_fidelity: bool = True      # judge: did the commanded push actually happen?
    physics_break: bool = False       # judge: did objects morph / teleport / vanish?
    confidence: float = 1.0
    notes: str = ""
    source: Literal["referee", "judge", "baseline", "human"] = "referee"


class Prediction(BaseModel):
    plan_id: str
    seed: int
    outcome: Optional[Outcome] = None
    passes: Optional[bool] = None
    valid: bool = True
