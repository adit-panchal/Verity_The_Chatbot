const test = require("node:test");
const assert = require("node:assert/strict");
const {
  buildPollinationsImageUrl,
} = require("../services/imageGenerationService");

test("Pollinations image URLs use FLUX and request no logo", () => {
  const url = new URL(
    buildPollinationsImageUrl("a cat on a branch", { seed: 123 }),
  );

  assert.equal(url.pathname, "/prompt/a%20cat%20on%20a%20branch");
  assert.equal(url.searchParams.get("width"), "1024");
  assert.equal(url.searchParams.get("height"), "1024");
  assert.equal(url.searchParams.get("model"), "flux");
  assert.equal(url.searchParams.get("nologo"), "true");
  assert.equal(url.searchParams.get("seed"), "123");
});

test("Pollinations image URLs preserve requested dimensions", () => {
  const url = new URL(
    buildPollinationsImageUrl("portrait", {
      width: 768,
      height: 1280,
      seed: 456,
    }),
  );

  assert.equal(url.searchParams.get("width"), "768");
  assert.equal(url.searchParams.get("height"), "1280");
});
