import type { AnswerRequestContext } from "@/domain/graph/types";

export interface AnswerRequest {
  context: AnswerRequestContext;
}

export interface AnswerProvider {
  generate(request: AnswerRequest): Promise<string>;
}
