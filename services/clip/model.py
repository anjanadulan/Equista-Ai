from io import BytesIO

import torch
from PIL import Image, UnidentifiedImageError
from transformers import CLIPImageProcessor, CLIPModel, CLIPTokenizerFast

CHECKPOINT = "openai/clip-vit-base-patch32"
REVISION = "3d74acf9a28c67741b2f4f2ea7635f0aaf6f0268"
MAX_IMAGE_SIDE = 2048


class ClipModel:
    def __init__(self):
        source = {"revision": REVISION, "local_files_only": True}
        self.model = CLIPModel.from_pretrained(CHECKPOINT, **source).eval()
        self.tokenizer = CLIPTokenizerFast.from_pretrained(CHECKPOINT, **source)
        self.image_processor = CLIPImageProcessor.from_pretrained(CHECKPOINT, **source)

    def text(self, value):
        inputs = self.tokenizer(value, return_tensors="pt", truncation=True, max_length=77)
        with torch.inference_mode():
            pooled = self.model.text_model(**inputs).pooler_output
            return self._normalize(self.model.text_projection(pooled))

    def image(self, value):
        try:
            with Image.open(BytesIO(value)) as image:
                if image.format != "WEBP" or image.n_frames != 1 or max(image.size) > MAX_IMAGE_SIDE:
                    raise ValueError("Invalid photo")
                pixels = self.image_processor(images=image.convert("RGB"), return_tensors="pt")
        except (UnidentifiedImageError, OSError, Image.DecompressionBombError):
            raise ValueError("Invalid photo") from None
        with torch.inference_mode():
            pooled = self.model.vision_model(**pixels).pooler_output
            return self._normalize(self.model.visual_projection(pooled))

    @staticmethod
    def _normalize(vector):
        norm = torch.linalg.vector_norm(vector, dim=-1, keepdim=True)
        if not torch.isfinite(norm).all().item() or not (norm > 0).all().item():
            raise RuntimeError("Invalid embedding norm")
        return (vector / norm)[0].tolist()
