export const IMAGE_NOT_CONFIGURED_MESSAGE =
  "A geração de imagem ainda não está configurada. Você pode enviar sua própria foto pelo botão de upload.";

export type ImageResult = { imageUrl: string | null; notConfigured: boolean; message: string | null };

export async function withImageConfiguration<T>(config: T | null, generate: (config: T) => Promise<string>): Promise<ImageResult> {
  if (!config) return { imageUrl: null, notConfigured: true, message: IMAGE_NOT_CONFIGURED_MESSAGE };
  return { imageUrl: await generate(config), notConfigured: false, message: null };
}