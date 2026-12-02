const DEFAULT_IMAGE_WIDTH = 1024;
const DEFAULT_IMAGE_HEIGHT = 1024;
const IMAGE_MODEL = "flux";

const buildPollinationsImageUrl = (
  prompt,
  {
    width = DEFAULT_IMAGE_WIDTH,
    height = DEFAULT_IMAGE_HEIGHT,
    seed = Math.floor(Math.random() * 1000000),
  } = {},
) => {
  const imageUrl = new URL(
    `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}`,
  );
  imageUrl.searchParams.set("width", width);
  imageUrl.searchParams.set("height", height);
  imageUrl.searchParams.set("seed", seed);
  imageUrl.searchParams.set("model", IMAGE_MODEL);
  imageUrl.searchParams.set("nologo", "true");
  return imageUrl.toString();
};

module.exports = { buildPollinationsImageUrl };
