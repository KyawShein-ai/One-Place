export interface OcrResult {
  text: string;
  confidence: number;
}

export interface OcrProvider {
  extractTextFromImage(input: { imageBase64: string }): Promise<OcrResult>;
}
