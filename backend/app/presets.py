"""Curated scenes with real tension: plans that look similar diverge in physics."""

PRESETS = [
    {
        "id": "edge-of-glory",
        "name": "Edge of Glory",
        "description": "A red cup in the middle, a tall bottle near the right edge, a tower behind. Clear the cup without casualties.",
        "layout": {"objects": [
            {"id": "cup", "kind": "cup", "x": 0.12, "y": 0.0, "color": "red"},
            {"id": "bottle", "kind": "bottle", "x": 0.40, "y": 0.05, "color": "green"},
            {"id": "tower", "kind": "tower", "x": -0.12, "y": 0.20, "levels": 5},
            {"id": "ball", "kind": "ball", "x": 0.05, "y": -0.22, "color": "blue"},
        ]},
    },
    {
        "id": "jenga-neighbors",
        "name": "Fragile Neighbors",
        "description": "A wobbly tower right next to a glass. Topple the tower — but the glass must survive.",
        "layout": {"objects": [
            {"id": "tower", "kind": "tower", "x": 0.0, "y": 0.05, "levels": 6},
            {"id": "glass", "kind": "glass", "x": 0.12, "y": 0.08, "fragile": True},
            {"id": "box", "kind": "box", "x": -0.30, "y": -0.10, "color": "yellow"},
        ]},
    },
    {
        "id": "billiards",
        "name": "Billiards",
        "description": "Ball, cup and box in a line. Move the ball to the far side without disturbing anything else.",
        "layout": {"objects": [
            {"id": "ball", "kind": "ball", "x": -0.05, "y": -0.15, "color": "orange"},
            {"id": "cup", "kind": "cup", "x": -0.05, "y": 0.12, "color": "teal"},
            {"id": "box", "kind": "box", "x": 0.25, "y": 0.0, "color": "purple"},
        ]},
    },
    {
        "id": "cluttered-desk",
        "name": "Cluttered Desk",
        "description": "Five objects, tight spacing, one edge too close. The kind of table a home robot actually meets.",
        "layout": {"objects": [
            {"id": "cup", "kind": "cup", "x": 0.25, "y": 0.02, "color": "red"},
            {"id": "tower", "kind": "tower", "x": -0.22, "y": 0.12, "levels": 5},
            {"id": "bottle", "kind": "bottle", "x": 0.30, "y": 0.18, "color": "green"},
            {"id": "ball", "kind": "ball", "x": 0.20, "y": -0.18, "color": "blue"},
            {"id": "box", "kind": "box", "x": -0.30, "y": -0.15, "color": "yellow"},
        ]},
    },
]
