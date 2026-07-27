import type { SelectionAnchor } from "@/domain/graph/types";
import { getAccent } from "@/features/workspace/accent-palette";
import styles from "@/features/workspace/components/turn-card.module.css";

export interface TextHighlight {
  id: string;
  anchor: SelectionAnchor;
  accentIndex: number;
  isDraft?: boolean;
}

interface HighlightedTextProps {
  content: string;
  highlights: TextHighlight[];
}

export function HighlightedText({
  content,
  highlights,
}: HighlightedTextProps) {
  if (highlights.length === 0) {
    return content;
  }

  const validHighlights = highlights.filter(
    ({ anchor }) =>
      anchor.startOffset >= 0 &&
      anchor.endOffset <= content.length &&
      anchor.endOffset > anchor.startOffset,
  );
  const boundaries = new Set<number>([0, content.length]);

  for (const { anchor } of validHighlights) {
    boundaries.add(anchor.startOffset);
    boundaries.add(anchor.endOffset);
  }

  const orderedBoundaries = [...boundaries].sort((a, b) => a - b);

  return orderedBoundaries.slice(0, -1).map((start, index) => {
    const end = orderedBoundaries[index + 1];
    const segment = content.slice(start, end);
    const activeHighlights = validHighlights.filter(
      ({ anchor }) =>
        anchor.startOffset <= start && anchor.endOffset >= end,
    );

    if (activeHighlights.length === 0) {
      return <span key={`${start}-${end}`}>{segment}</span>;
    }

    const primary =
      activeHighlights.find(({ isDraft }) => isDraft) ??
      activeHighlights[activeHighlights.length - 1];
    const accent = getAccent(primary.accentIndex);

    return (
      <mark
        className={styles.highlight}
        data-draft={primary.isDraft ? "true" : undefined}
        data-highlight-id={primary.id}
        key={`${start}-${end}-${primary.id}`}
        style={{
          backgroundColor: accent.soft,
          boxShadow: `inset 0 -1px 0 ${accent.strong}`,
          color: accent.ink,
        }}
      >
        {segment}
      </mark>
    );
  });
}

