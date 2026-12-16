from io import BytesIO
from PIL import Image, ImageOps

Image.MAX_IMAGE_PIXELS = 16_000_000

def compose(images):
    # Always use a photo, even without evidence, so subsequent edits retain one message ID.
    panels = []
    for raw in images:
        with Image.open(BytesIO(raw)) as source:
            if source.width * source.height > Image.MAX_IMAGE_PIXELS:
                raise ValueError("Evidence dimensions exceed limit")
            image = ImageOps.exif_transpose(source).convert("RGB")
            image.thumbnail((1200, 1400))
            panels.append(image)
    width = max((p.width for p in panels), default=800)
    height = sum(p.height for p in panels) + max(0, len(panels)-1)*16 if panels else 450
    canvas = Image.new("RGB", (width, height), "#15151b")
    y = 0
    for panel in panels:
        canvas.paste(panel, ((width-panel.width)//2, y))
        y += panel.height + 16
        panel.close()
    if not panels:
        from PIL import ImageDraw
        ImageDraw.Draw(canvas).text((40, 40), "FREE FIRE MAX | Tournament record", fill="white")
    result = BytesIO()
    canvas.save(result, "JPEG", quality=85, optimize=True)
    canvas.close()
    result.seek(0)
    result.name = "tournament.jpg"
    return result
