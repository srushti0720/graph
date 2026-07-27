import type { SelectionAnchor } from "@/domain/graph/types";

function containsRange(container: HTMLElement, range: Range): boolean {
  return (
    container.contains(range.startContainer) &&
    container.contains(range.endContainer)
  );
}

export function rangeToSelectionAnchor(
  container: HTMLElement,
  range: Range,
  responseId: string,
  expectedContent: string,
): SelectionAnchor | null {
  if (range.collapsed || !containsRange(container, range)) {
    return null;
  }

  const before = range.cloneRange();
  before.selectNodeContents(container);
  before.setEnd(range.startContainer, range.startOffset);

  const selectedText = range.toString();
  const leadingWhitespace = selectedText.length - selectedText.trimStart().length;
  const trailingWhitespace =
    selectedText.length - selectedText.trimEnd().length;
  const startOffset = before.toString().length + leadingWhitespace;
  const endOffset =
    before.toString().length + selectedText.length - trailingWhitespace;

  if (endOffset <= startOffset) {
    return null;
  }

  const exactQuote = expectedContent.slice(startOffset, endOffset);

  if (!exactQuote.trim()) {
    return null;
  }

  return {
    sourceResponseId: responseId,
    startOffset,
    endOffset,
    exactQuote,
  };
}

export function rangesOverlap(
  first: Pick<SelectionAnchor, "startOffset" | "endOffset">,
  second: Pick<SelectionAnchor, "startOffset" | "endOffset">,
): boolean {
  return (
    first.startOffset < second.endOffset &&
    second.startOffset < first.endOffset
  );
}

