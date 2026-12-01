import { test } from "node:test";
import { strict as assert } from "node:assert";
import { extractGeminiImage } from "./gemini-image";

test("converte a imagem inline do Gemini em uma URL exibível", () => {
  const result = extractGeminiImage({
    candidates: [{
      content: {
        parts: [
          { inlineData: { mimeType: "image/png", data: "aW1hZ2Vt" } },
        ],
      },
    }],
  });
  assert.equal(result, "data:image/png;base64,aW1hZ2Vt");
});

test("aceita o formato inline_data e informa quando não há imagem", () => {
  const result = extractGeminiImage({
    candidates: [{ content: { parts: [{ inline_data: { mime_type: "image/jpeg", data: "Zm90bw" } }] } }],
  });
  assert.equal(result, "data:image/jpeg;base64,Zm90bw");
  assert.throws(() => extractGeminiImage({ candidates: [] }), /não retornou uma imagem/);
});
