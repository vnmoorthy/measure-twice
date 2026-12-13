"""LLM roles.

- Claude Opus 5.5 = PAN 2's "conceptual reasoner": scene block, diverse plan proposals, rule -> predicate,
  object detection for webcam photos.
- OpenAI GPT-6.3-astra = blind vision judge (different model family from the planner, so it cannot share
  the planner's priors) and the photo-only baseline predictor used in the ablation.
Every call has a deterministic fallback so the product never dead-ends on stage.
"""
from __future__ import annotations

import asyncio
import base64
import json
import os
from pathlib import Path
from typing import Any, Optional

from ..core.models import KIND_NOUN, ActionSpec, Layout, ObjectOutcome, Outcome
from . import predicate as P
from .caption import template_scene_block

PLANNER_MODEL = os.environ.get("PLANNER_MODEL", "claude-opus-5-5")
JUDGE_MODEL = os.environ.get("JUDGE_MODEL", "gpt-6.3-astra")


def _b64(path: Path) -> str:
    return base64.b64encode(path.read_bytes()).decode()


def _mime(path: Path) -> str:
    return "image/png" if path.suffix.lower() == ".png" else "image/jpeg"


# ----------------------------------------------------------------------------------------------- Claude
class Planner:
    def __init__(self):
        self.key = os.environ.get("ANTHROPIC_API_KEY", "")
        self._client = None
        if self.key:
            from anthropic import AsyncAnthropic
            self._client = AsyncAnthropic(api_key=self.key)

    @property
    def available(self) -> bool:
        return self._client is not None

    async def _tool_call(self, system: str, content: list, tool_name: str, schema: dict, max_tokens: int = 6000) -> dict:
        content = list(content) + [{"type": "text", "text": f"Respond ONLY by calling the `{tool_name}` tool exactly once."}]
        r = await self._client.messages.create(
            model=PLANNER_MODEL, max_tokens=max_tokens, system=system,
            tools=[{"name": tool_name, "description": "Return the structured result.", "input_schema": schema}],
            tool_choice={"type": "auto"},
            messages=[{"role": "user", "content": content}],
        )
        for b in r.content:
            if getattr(b, "type", "") == "tool_use":
                return b.input
        text = "".join(getattr(b, "text", "") for b in r.content)
        i, j = text.find("{"), text.rfind("}")
        if i >= 0 and j > i:
            return json.loads(text[i:j + 1])
        raise RuntimeError("planner returned no tool call")

    async def plan(self, layout: Layout, objective: str, n: int, image: Optional[Path]) -> dict:
        """Returns {"scene_block": {...}, "plans": [ActionSpec...], "predicate": {...}}."""
        labels = {o.id: o.label for o in layout.objects}
        if not self.available:
            return self._fallback_plan(layout, objective, n)
        objs = "\n".join(f"- id={o.id}: {o.label} at x={o.x:+.2f} m, y={o.y:+.2f} m" + (" (fragile)" if o.fragile else "") for o in layout.objects)
        system = (
            "You are the conceptual reasoner for a robot that rehearses actions in IFM's PAN 2 world model before acting. "
            "The robot has one tool: a flat orange paddle that pushes a single target object from one side (left/right/front/back), "
            "a distance bin (short≈8 cm, medium≈20 cm, long≈40 cm) at a speed (gentle≈2 s push, fast≈0.8 s push). "
            "Table is 1.2 m (x -0.6..0.6, +x = right as seen from the camera) by 0.8 m (y -0.4..0.4, +y = away from camera). "
            "'left' approach means the paddle starts on the object's left and pushes it toward +x; 'front' pushes it toward +y (away from camera); "
            "'back' pushes toward -y (toward camera); 'right' pushes toward -x. Objects can be shoved into other objects or off an edge."
        )
        schema = {
            "type": "object",
            "properties": {
                "scene_block": {
                    "type": "object",
                    "properties": {
                        "video_style": {"type": "string"}, "lighting": {"type": "string"}, "perspective_view": {"type": "string"},
                        "init_frame_visual_description": {"type": "string", "description": "<=150 words, the visible first frame only, no future action, no camera travel"},
                    },
                    "required": ["video_style", "lighting", "perspective_view", "init_frame_visual_description"],
                },
                "predicate": {"type": "object", "description": "success condition in the predicate language"},
                "plans": {
                    "type": "array", "minItems": n, "maxItems": n,
                    "items": {
                        "type": "object",
                        "properties": {
                            "target": {"type": "string", "enum": list(labels)},
                            "approach": {"type": "string", "enum": ["left", "right", "front", "back"]},
                            "distance": {"type": "string", "enum": ["short", "medium", "long"]},
                            "speed": {"type": "string", "enum": ["gentle", "fast"]},
                            "rationale": {"type": "string", "description": "<=18 words"},
                        },
                        "required": ["target", "approach", "distance", "speed", "rationale"],
                    },
                },
            },
            "required": ["scene_block", "predicate", "plans"],
        }
        text = (
            f"Objects on the table:\n{objs}\n\nObjective from the human: \"{objective}\"\n\n"
            f"1) Write the PAN 2 scene block for the attached first frame (one continuous static shot). In init_frame_visual_description "
            f"describe the table and the objects ONLY (do NOT mention the robot paddle or arm — it is added per plan). Be faithful to the image.\n"
            f"2) Compile the objective into a predicate using exactly this language (use only the boolean fields moved/toppled/off_table — "
            f"a video judge cannot measure centimetres):\n{P.__doc__}\n"
            f"Object ids: {list(labels)}.\n"
            f"3) Propose {n} physically DISTINCT candidate pushes that plausibly achieve the objective — vary target/approach/distance/speed, "
            f"include at least one bold/risky option and one conservative option, so that imagining them is informative. "
            f"Never describe outcomes in the rationale as certain."
        )
        content: list[Any] = []
        if image is not None:
            content.append({"type": "image", "source": {"type": "base64", "media_type": _mime(image), "data": _b64(image)}})
        content.append({"type": "text", "text": text})
        try:
            out = await asyncio.wait_for(self._tool_call(system, content, "plan", schema), timeout=90)
            plans = [ActionSpec(**p) for p in out["plans"]][:n]
            pred = P.normalize(out["predicate"])
            if P.validate(pred, list(labels)):
                pred = self._fallback_plan(layout, objective, n)["predicate"]
            sb = out["scene_block"]
            sb["init_frame_visual_description"] = " ".join(sb["init_frame_visual_description"].split()[:190])
            # dedupe plans
            seen, uniq = set(), []
            for p in plans:
                if p.key() not in seen:
                    seen.add(p.key())
                    uniq.append(p)
            for p in self._fallback_plan(layout, objective, n)["plans"]:
                if len(uniq) >= n:
                    break
                if p.key() not in seen:
                    seen.add(p.key())
                    uniq.append(p)
            return {"scene_block": sb, "plans": uniq[:n], "predicate": pred, "planner": PLANNER_MODEL}
        except Exception as e:  # noqa: BLE001
            fb = self._fallback_plan(layout, objective, n)
            fb["planner_error"] = str(e)[:300]
            return fb

    def _fallback_plan(self, layout: Layout, objective: str, n: int) -> dict:
        objective_l = objective.lower()
        target = next((o for o in layout.objects if o.color in objective_l or KIND_NOUN[o.kind].split()[-1] in objective_l), layout.objects[0])
        combos = [("left", "medium", "gentle"), ("right", "long", "fast"), ("front", "short", "gentle"), ("back", "medium", "fast"),
                  ("left", "long", "fast"), ("right", "short", "gentle")]
        plans = [ActionSpec(target=target.id, approach=a, distance=d, speed=s, rationale="template candidate") for a, d, s in combos[:n]]
        pred = {"and": [{"field": "moved", "object": target.id, "value": True}, {"field": "off_table", "object": "*", "value": False}]}
        return {"scene_block": template_scene_block(layout), "plans": plans, "predicate": pred, "planner": "template"}

    async def detect_objects(self, image: Path) -> list[dict]:
        """Webcam/photo scenes: list the objects with approximate table coordinates."""
        if not self.available:
            return [{"id": "object1", "kind": "cup", "x": 0.0, "y": 0.0, "color": "red"}]
        schema = {"type": "object", "properties": {"objects": {"type": "array", "items": {"type": "object", "properties": {
            "id": {"type": "string"}, "kind": {"type": "string", "enum": ["cup", "glass", "bottle", "ball", "box", "tower"]},
            "color": {"type": "string"}, "x": {"type": "number"}, "y": {"type": "number"}}, "required": ["id", "kind", "color", "x", "y"]}}},
            "required": ["objects"]}
        content = [{"type": "image", "source": {"type": "base64", "media_type": _mime(image), "data": _b64(image)}},
                   {"type": "text", "text": "List up to 6 graspable objects on the table. Map each to the closest kind. Estimate x in [-0.6,0.6] (left→right as seen) and y in [-0.4,0.4] (near→far). Use short lowercase ids like 'cup', 'bottle2'."}]
        out = await asyncio.wait_for(self._tool_call("You are a precise scene parser.", content, "objects", schema, 1500), timeout=60)
        return out["objects"]


# ----------------------------------------------------------------------------------------------- OpenAI judge
OUTCOME_SCHEMA_PROPS = {
    "moved": {"type": "boolean"}, "toppled": {"type": "boolean"}, "off_table": {"type": "boolean"},
}


def _judge_schema(ids: list[str]) -> dict:
    return {
        "type": "object", "additionalProperties": False,
        "properties": {
            "objects": {"type": "object", "additionalProperties": False, "required": ids,
                        "properties": {i: {"type": "object", "additionalProperties": False, "required": list(OUTCOME_SCHEMA_PROPS), "properties": OUTCOME_SCHEMA_PROPS} for i in ids}},
            "action_fidelity": {"type": "boolean"},
            "physics_break": {"type": "boolean"},
            "confidence": {"type": "number"},
            "notes": {"type": "string"},
        },
        "required": ["objects", "action_fidelity", "physics_break", "confidence", "notes"],
    }


class Judge:
    def __init__(self):
        self.key = os.environ.get("OPENAI_API_KEY", "")
        self._client = None
        if self.key:
            from openai import AsyncOpenAI
            self._client = AsyncOpenAI(api_key=self.key)

    @property
    def available(self) -> bool:
        return self._client is not None

    async def _ask(self, prompt: str, images: list[Path], schema: dict) -> dict:
        content: list[dict] = [{"type": "input_text", "text": prompt}]
        for p in images:
            content.append({"type": "input_image", "image_url": f"data:{_mime(p)};base64,{_b64(p)}"})
        r = await self._client.responses.create(
            model=JUDGE_MODEL,
            input=[{"role": "user", "content": content}],
            text={"format": {"type": "json_schema", "name": "outcome", "schema": schema, "strict": True}},
        )
        return json.loads(r.output_text)

    @staticmethod
    def _objlist(objects: list[tuple[str, str]]) -> str:
        return "\n".join(f"- {i}: {label}" for i, label in objects)

    async def judge_clip(self, frames: list[Path], objects: list[tuple[str, str]], action_text: str) -> Outcome:
        ids = [i for i, _ in objects]
        prompt = (
            "You are a blind, strict physics judge. The images are frames sampled in time order (first = start, last = end) from a short "
            "video of a tabletop. A robot paddle was commanded to: " + action_text + ".\n"
            "For EACH object below report, comparing the LAST frame to the FIRST frame: moved (shifted more than ~2 cm), "
            "toppled (no longer upright / tower no longer stacked; a ball never counts as toppled), off_table (it ends on the floor or "
            "leaves the tabletop). If an object disappears or morphs into something else, set physics_break=true and judge it as off_table only "
            "if you can see it leave over an edge. action_fidelity = did the paddle actually push the commanded object from the commanded side? "
            "confidence in [0,1]. Be literal about what is visible, not what should happen.\nObjects:\n" + self._objlist(objects)
        )
        if not self.available:
            raise RuntimeError("OPENAI_API_KEY not set")
        out = await asyncio.wait_for(self._ask(prompt, frames, _judge_schema(ids)), timeout=120)
        return Outcome(objects={i: ObjectOutcome(**out["objects"][i]) for i in ids}, action_fidelity=out["action_fidelity"],
                       physics_break=out["physics_break"], confidence=float(out["confidence"]), notes=out["notes"][:400], source="judge")

    async def predict_from_photo(self, first_frame: Path, objects: list[tuple[str, str]], action_text: str) -> Outcome:
        """Ablation baseline: same model, same question, but NO world model — just the still photo."""
        ids = [i for i, _ in objects]
        prompt = (
            "You are predicting physics from a single photo. The image shows a tabletop BEFORE an action. A robot paddle will: "
            + action_text + ".\nPredict, for EACH object, whether at the end it will have moved (>~2 cm), toppled (balls never topple), "
            "or ended off the table. action_fidelity=true, physics_break=false. Give your confidence in [0,1].\nObjects:\n" + self._objlist(objects)
        )
        if not self.available:
            raise RuntimeError("OPENAI_API_KEY not set")
        out = await asyncio.wait_for(self._ask(prompt, [first_frame], _judge_schema(ids)), timeout=120)
        return Outcome(objects={i: ObjectOutcome(**out["objects"][i]) for i in ids}, confidence=float(out["confidence"]),
                       notes=out["notes"][:400], source="baseline")
