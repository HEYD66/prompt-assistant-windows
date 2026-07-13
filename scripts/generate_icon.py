from pathlib import Path

from PIL import Image, ImageDraw


SIZE = 2048
OUTPUT = Path(__file__).resolve().parents[1] / "resources"

image = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
draw = ImageDraw.Draw(image)

draw.rounded_rectangle((0, 0, SIZE - 1, SIZE - 1), radius=416, fill="#171a1b")
draw.rounded_rectangle(
    (112, 112, SIZE - 112, SIZE - 112),
    radius=320,
    fill="#222627",
    outline="#3a4142",
    width=32,
)

teal = "#2eb5aa"
stroke = 176
left = [(712, 616), (400, 1024), (712, 1432)]
right = [(1336, 616), (1648, 1024), (1336, 1432)]
draw.line(left, fill=teal, width=stroke, joint="curve")
draw.line(right, fill=teal, width=stroke, joint="curve")
for x, y in left + right:
    radius = stroke // 2
    draw.ellipse((x - radius, y - radius, x + radius, y + radius), fill=teal)

center_x, center_y = 1028, 844
sparkle = [
    (center_x, 504),
    (center_x + 68, 772),
    (center_x + 312, center_y),
    (center_x + 68, 916),
    (center_x, 1188),
    (center_x - 72, 916),
    (center_x - 316, center_y),
    (center_x - 72, 772),
]
draw.polygon(sparkle, fill="#f4f7f7")
draw.ellipse((1136, 1200, 1280, 1344), fill="#e3a23b")

image = image.resize((512, 512), Image.Resampling.LANCZOS)
OUTPUT.mkdir(parents=True, exist_ok=True)
image.save(OUTPUT / "icon.png")
image.save(
    OUTPUT / "icon.ico",
    sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
)
