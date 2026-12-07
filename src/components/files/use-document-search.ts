"use client";

import { useCallback, useMemo, useRef, useState, type RefObject } from "react";

const MAX_MATCHES = 1000;

export type DocumentSearchMatch = {
  start: number;
  end: number;
};

export function useDocumentSearch({
  content,
  textareaRef,
  highlightRef,
  onRequireEditor,
}: {
  content: string;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  highlightRef: RefObject<HTMLDivElement | null>;
  onRequireEditor: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const { matches, truncated } = useMemo(() => {
    const query = term.trim().toLowerCase();
    if (!query) return { matches: [] as DocumentSearchMatch[], truncated: false };

    const haystack = content.toLowerCase();
    const result: DocumentSearchMatch[] = [];
    let from = 0;
    while (result.length < MAX_MATCHES) {
      const index = haystack.indexOf(query, from);
      if (index === -1) break;
      result.push({ start: index, end: index + query.length });
      from = index + Math.max(1, query.length);
    }

    return {
      matches: result,
      truncated: result.length === MAX_MATCHES && haystack.indexOf(query, from) !== -1,
    };
  }, [content, term]);

  const revealRange = useCallback(
    (start: number, end: number) => {
      const textarea = textareaRef.current;
      if (!textarea) return;

      const line = content.slice(0, start).split("\n").length - 1;
      textarea.setSelectionRange(start, end);
      textarea.scrollTop = Math.max(0, line * 24 - textarea.clientHeight / 2);
      if (highlightRef.current) {
        highlightRef.current.scrollTop = textarea.scrollTop;
        highlightRef.current.scrollLeft = textarea.scrollLeft;
      }
    },
    [content, highlightRef, textareaRef],
  );

  const reveal = useCallback(
    (index: number) => {
      const match = matches[index];
      if (match) revealRange(match.start, match.end);
    },
    [matches, revealRange],
  );

  const updateTerm = useCallback(
    (value: string) => {
      setTerm(value);
      setActive(0);

      const query = value.trim().toLowerCase();
      if (!query) return;
      const index = content.toLowerCase().indexOf(query);
      if (index !== -1) revealRange(index, index + query.length);
    },
    [content, revealRange],
  );

  const openSearch = useCallback(() => {
    onRequireEditor();
    setOpen(true);
    setActive(0);
    window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
  }, [onRequireEditor]);

  const closeSearch = useCallback(() => {
    setOpen(false);
    setTerm("");
    setActive(0);
    textareaRef.current?.focus();
  }, [textareaRef]);

  const next = useCallback(() => {
    if (matches.length === 0) return;
    const index = (active + 1) % matches.length;
    setActive(index);
    reveal(index);
  }, [active, matches.length, reveal]);

  const prev = useCallback(() => {
    if (matches.length === 0) return;
    const index = (active - 1 + matches.length) % matches.length;
    setActive(index);
    reveal(index);
  }, [active, matches.length, reveal]);

  return {
    open,
    term,
    setTerm: updateTerm,
    active,
    matches,
    truncated,
    inputRef,
    openSearch,
    closeSearch,
    next,
    prev,
  };
}
