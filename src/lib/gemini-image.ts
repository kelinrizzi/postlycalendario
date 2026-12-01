const GEMINI_IMAGE_MODEL = "gemini-2.5-flash-image";
const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_IMAGE_MODEL}:generateContent`;

type GeminiInlineData = {
  mimeType?: string;
  mime_type?: string;
  data?: string;
};

type GeminiImageResponse = {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        inlineData?: GeminiInlineData;
        inline_data?: GeminiInlineData;
      }>;
    };
  }>;
};

export function extractGeminiImage(payload: GeminiImageResponse): string {
  for (const candidate of payload.candidates ?? []) {
    for (const part of candidate.content?.parts ?? []) {
      const inline = part.inlineData ?? part.inline_data;
      if (!inline?.data) continue;
      const mimeType = inline.mimeType ?? inline.mime_type ?? "image/png";
      return `data:${mimeType};base64,${inline.data}`;
    }
  }
  throw new Error("O Gemini não retornou uma imagem. Tente ajustar o prompt e gerar novamente.");
}

async function imageUrlToInlineData(imageUrl: string): Promise<{ mimeType: string; data: string }> {
  const dataUrlMatch = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([a-zA-Z0-9+/=\s]+)$/.exec(imageUrl);
  if (dataUrlMatch) {
    const mimeType = dataUrlMatch[1];
    const data = dataUrlMatch[2];
    if (mimeType && data) return { mimeType, data: data.replace(/\s/g, "") };
  }

  if (!/^https:\/\//.test(imageUrl)) {
    throw new Error("A imagem atual não pôde ser lida. Faça upload dela novamente e tente outra vez.");
  }

  const response = await fetch(imageUrl, { redirect: "follow" });
  if (!response.ok) throw new Error("Não foi possível carregar a imagem atual para edição.");
  const mimeType = response.headers.get("content-type")?.split(";")[0] || "image/png";
  if (!mimeType.startsWith("image/")) throw new Error("O conteúdo atual não é uma imagem válida.");
  const bytes = new Uint8Array(await response.arrayBuffer());
  let binary = "";
  const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }
  return { mimeType, data: btoa(binary) };
}

export async function callGeminiImage(options: {
  apiKey: string;
  prompt: string;
  imageUrl?: string;
}): Promise<string> {
  const parts: Array<Record<string, unknown>> = [
    {
      text: `Generate one polished, professional square Instagram post image (1:1 aspect ratio), without adding typography unless explicitly requested. Brief: ${options.prompt}`,
    },
  ];

  if (options.imageUrl) {
    const inlineData = await imageUrlToInlineData(options.imageUrl);
    parts.push({ inlineData });
  }

  const response = await fetch(GEMINI_ENDPOINT, {
    method: "POST",
    redirect: "follow",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": options.apiKey,
    },
    body: JSON.stringify({
      contents: [{ role: "user", parts }],
      generationConfig: {
        responseModalities: ["TEXT", "IMAGE"],
        imageConfig: { aspectRatio: "1:1" },
      },
    }),
  });

  if (!response.ok) {
    if (response.status === 429) {
      throw new Error("Limite de requisições do Gemini atingido. Tente novamente em instantes.");
    }
    if (response.status === 401 || response.status === 403) {
      throw new Error("A chave do Gemini foi recusada. Verifique a configuração da GEMINI_API_KEY.");
    }
    throw new Error("Não foi possível gerar a imagem com o Gemini agora. Tente novamente.");
  }

  return extractGeminiImage((await response.json()) as GeminiImageResponse);
}
