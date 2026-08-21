export type SemanticMatchInput = {
  productTitle: string;
  productDescription: string;
  productCategory: string;
  productPrice: number;
  alertQuery: string;
  alertCategory?: string;
};

export type SemanticMatchResult = {
  matched: boolean;
  score: number;
  reason: string;
  cached: boolean;
  providerId?: string;
  model?: string;
};
