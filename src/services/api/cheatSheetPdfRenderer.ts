import type { jsPDF } from 'jspdf';
import type { CheatSheet } from '../ai/cheatSheetService';

export interface InlineSpan {
  text: string;
  style: 'normal' | 'bold' | 'italic' | 'code';
}

export interface ListItem {
  text: string;
  indent: number;
  marker?: string;
}

export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'list'; ordered: boolean; items: ListItem[] }
  | { type: 'code'; language: string; code: string }
  | { type: 'hr' };

interface StyledToken {
  text: string;
  style: InlineSpan['style'];
  isSpace: boolean;
}

const UNICODE_REPLACEMENTS: [RegExp, string][] = [
  [/\r\n?/g, '\n'],
  [/[\u2010\u2011\u2012\u2013\u2014\u2015\u2212]/g, '-'],
  [/[\u2018\u2019\u201A\u2032]/g, "'"],
  [/[\u201C\u201D\u201E\u2033]/g, '"'],
  [/\u2026/g, '...'],
  [/[\u00A0\u2002-\u200A\u202F\u205F\u3000]/g, ' '],
  [/[\u200B-\u200D\uFEFF\u00AD]/g, ''],
  [/[\u2192\u2794]/g, '->'],
  [/\u2190/g, '<-'],
  [/\u2194/g, '<->'],
  [/\u2260/g, '!='],
  [/\u2264/g, '<='],
  [/\u2265/g, '>='],
  [/\u00D7/g, 'x'],
  [/\u2022/g, '-'],
];

/**
 * Normalizes AI-generated Unicode punctuation (such as non-breaking hyphens U+2011
 * and smart quotes) into WinAnsi-safe characters so jsPDF built-in fonts do not
 * emit broken character spacing or overflow page boundaries.
 */
export function sanitizePdfText(text: string): string {
  if (!text) return '';
  let result = text;
  for (const [pattern, replacement] of UNICODE_REPLACEMENTS) {
    result = result.replace(pattern, replacement);
  }
  // Keep printable ASCII, newline, tab, and standard Latin-1 printable range.
  return result.replace(/[^\x09\x0A\x20-\x7E\xA1-\xFF]/g, '');
}

/**
 * Parses inline Markdown spans (**bold**, *italic*, `code`) in a single pass
 * without altering slashes/asterisks in C-style comments like /* ... *\/.
 */
export function parseInlineSpans(rawText: string): InlineSpan[] {
  const text = sanitizePdfText(rawText);
  if (!text) return [];

  const spans: InlineSpan[] = [];
  const tokenRegex = /`([^`\n]+)`|\*\*([^*\n]+(?:\*(?!\*)[^*\n]*)*)\*\*|__([^_\n]+)__|(?<![*\w/])\*(?!\s)([^*\n]+?)(?<!\s)\*(?![*\w/])/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      spans.push({ text: text.slice(lastIndex, match.index), style: 'normal' });
    }

    if (match[1] !== undefined) {
      spans.push({ text: match[1], style: 'code' });
    } else if (match[2] !== undefined) {
      spans.push({ text: match[2], style: 'bold' });
    } else if (match[3] !== undefined) {
      spans.push({ text: match[3], style: 'bold' });
    } else if (match[4] !== undefined) {
      spans.push({ text: match[4], style: 'italic' });
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    spans.push({ text: text.slice(lastIndex), style: 'normal' });
  }

  return spans.filter((s) => s.text.length > 0);
}

function normalizeHeadingKey(text: string): string {
  return sanitizePdfText(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parses Markdown content into structured blocks (headings, paragraphs,
 * ordered/unordered lists, fenced code blocks, and horizontal rules).
 * Deduplicates a leading heading that repeats `sectionHeading`.
 */
export function parseMarkdownBlocks(rawMarkdown: string, sectionHeading?: string): MarkdownBlock[] {
  const normalized = sanitizePdfText(rawMarkdown).trim();
  if (!normalized) return [];

  const lines = normalized.split('\n');
  const blocks: MarkdownBlock[] = [];

  let paragraphLines: string[] = [];
  let activeList: { ordered: boolean; items: ListItem[] } | null = null;
  let inCodeBlock = false;
  let codeLanguage = '';
  let codeLines: string[] = [];

  const flushParagraph = () => {
    if (paragraphLines.length > 0) {
      blocks.push({ type: 'paragraph', text: paragraphLines.join(' ').trim() });
      paragraphLines = [];
    }
  };

  const flushList = () => {
    if (activeList && activeList.items.length > 0) {
      blocks.push({ type: 'list', ordered: activeList.ordered, items: activeList.items });
      activeList = null;
    }
  };

  for (const line of lines) {
    if (inCodeBlock) {
      if (/^\s*```\s*$/.test(line)) {
        blocks.push({
          type: 'code',
          language: codeLanguage,
          code: codeLines.join('\n').replace(/\n+$/, ''),
        });
        inCodeBlock = false;
        codeLanguage = '';
        codeLines = [];
      } else {
        codeLines.push(line);
      }
      continue;
    }

    const fenceMatch = line.match(/^\s*```([a-zA-Z0-9_+-]*)\s*$/);
    if (fenceMatch) {
      flushParagraph();
      flushList();
      inCodeBlock = true;
      codeLanguage = fenceMatch[1] || '';
      codeLines = [];
      continue;
    }

    if (/^\s*$/.test(line)) {
      flushParagraph();
      flushList();
      continue;
    }

    if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      flushParagraph();
      flushList();
      blocks.push({ type: 'hr' });
      continue;
    }

    const headingMatch = line.match(/^\s*(#{1,3})\s+(.+?)\s*#*$/);
    if (headingMatch) {
      flushParagraph();
      flushList();
      const level = headingMatch[1].length as 1 | 2 | 3;
      blocks.push({ type: 'heading', level, text: headingMatch[2].trim() });
      continue;
    }

    const unorderedMatch = line.match(/^(\s*)[-*+]\s+(.+)$/);
    if (unorderedMatch) {
      flushParagraph();
      const indent = Math.min(3, Math.floor(unorderedMatch[1].length / 2));
      if (!activeList || activeList.ordered) {
        flushList();
        activeList = { ordered: false, items: [] };
      }
      activeList.items.push({ text: unorderedMatch[2].trim(), indent });
      continue;
    }

    const orderedMatch = line.match(/^(\s*)(\d+\.)\s+(.+)$/);
    if (orderedMatch) {
      flushParagraph();
      const indent = Math.min(3, Math.floor(orderedMatch[1].length / 2));
      if (!activeList || !activeList.ordered) {
        flushList();
        activeList = { ordered: true, items: [] };
      }
      activeList.items.push({
        text: orderedMatch[3].trim(),
        indent,
        marker: orderedMatch[2],
      });
      continue;
    }

    if (activeList && activeList.items.length > 0 && /^\s{2,}\S/.test(line)) {
      const lastItem = activeList.items[activeList.items.length - 1];
      lastItem.text = `${lastItem.text} ${line.trim()}`;
      continue;
    }

    flushList();
    paragraphLines.push(line.trim());
  }

  if (inCodeBlock) {
    blocks.push({
      type: 'code',
      language: codeLanguage,
      code: codeLines.join('\n').replace(/\n+$/, ''),
    });
  }

  flushParagraph();
  flushList();

  if (sectionHeading && blocks.length > 0 && blocks[0].type === 'heading') {
    const firstKey = normalizeHeadingKey(blocks[0].text);
    const sectionKey = normalizeHeadingKey(sectionHeading);
    if (firstKey && sectionKey && (firstKey === sectionKey || firstKey.startsWith(sectionKey) || sectionKey.startsWith(firstKey))) {
      blocks.shift();
    }
  }

  return blocks;
}

function tokenizeSpans(spans: InlineSpan[]): StyledToken[] {
  const tokens: StyledToken[] = [];
  for (const span of spans) {
    if (span.style === 'code') {
      tokens.push({ text: span.text, style: 'code', isSpace: false });
      continue;
    }
    const parts = span.text.split(/(\s+)/);
    for (const part of parts) {
      if (!part) continue;
      tokens.push({
        text: part,
        style: span.style,
        isSpace: /^\s+$/.test(part),
      });
    }
  }
  return tokens;
}

/**
 * Renders a CheatSheet onto an A4 jsPDF document with proper Markdown block
 * formatting, inline span styling, dark fenced code blocks, and WinAnsi safety.
 */
export function renderCheatSheetPdf(doc: jsPDF, cheatSheet: CheatSheet): void {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 18;
  const contentWidth = pageWidth - margin * 2;
  const bottomLimit = pageHeight - 20;
  let y = margin;

  const ensureSpace = (neededHeight: number) => {
    if (y + neededHeight > bottomLimit) {
      doc.addPage();
      y = margin;
    }
  };

  const applyTokenFont = (style: InlineSpan['style'], fontSize: number) => {
    if (style === 'code') {
      doc.setFont('courier', 'normal');
      doc.setFontSize(Math.max(7.5, fontSize - 0.6));
    } else if (style === 'bold') {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(fontSize);
    } else if (style === 'italic') {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(fontSize);
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(fontSize);
    }
  };

  const measureTokenWidth = (token: StyledToken, fontSize: number): number => {
    applyTokenFont(token.style, fontSize);
    const w = doc.getTextWidth(token.text);
    return token.style === 'code' ? w + 2.2 : w;
  };

  const renderInlineText = (
    rawText: string,
    x: number,
    maxWidth: number,
    options: {
      fontSize?: number;
      lineHeight?: number;
      color?: [number, number, number];
      baseStyle?: 'normal' | 'bold' | 'italic';
    } = {}
  ) => {
    const fontSize = options.fontSize ?? 9.5;
    const lineHeight = options.lineHeight ?? 4.8;
    const textColor = options.color ?? [51, 65, 85];
    const baseStyle = options.baseStyle ?? 'normal';

    const spans = parseInlineSpans(rawText).map((s) =>
      s.style === 'normal' && baseStyle !== 'normal' ? { ...s, style: baseStyle } : s
    );
    const rawTokens = tokenizeSpans(spans);
    if (rawTokens.length === 0) return;

    // Split any oversized single token so it never overflows maxWidth
    const tokens: StyledToken[] = [];
    for (const token of rawTokens) {
      if (token.isSpace || measureTokenWidth(token, fontSize) <= maxWidth) {
        tokens.push(token);
      } else {
        applyTokenFont(token.style, fontSize);
        const chunks: string[] = doc.splitTextToSize(token.text, Math.max(20, maxWidth - 3));
        chunks.forEach((chunk, idx) => {
          if (idx > 0) tokens.push({ text: ' ', style: 'normal', isSpace: true });
          tokens.push({ text: chunk, style: token.style, isSpace: false });
        });
      }
    }

    const lines: StyledToken[][] = [];
    let currentLine: StyledToken[] = [];
    let currentWidth = 0;

    for (const token of tokens) {
      if (token.isSpace && currentLine.length === 0) continue;
      const w = measureTokenWidth(token, fontSize);

      if (!token.isSpace && currentLine.length > 0 && currentWidth + w > maxWidth) {
        while (currentLine.length > 0 && currentLine[currentLine.length - 1].isSpace) {
          currentLine.pop();
        }
        lines.push(currentLine);
        currentLine = [token];
        currentWidth = w;
      } else {
        currentLine.push(token);
        currentWidth += w;
      }
    }

    while (currentLine.length > 0 && currentLine[currentLine.length - 1].isSpace) {
      currentLine.pop();
    }
    if (currentLine.length > 0) {
      lines.push(currentLine);
    }

    for (const lineTokens of lines) {
      ensureSpace(lineHeight);
      let cursorX = x;

      for (const token of lineTokens) {
        const tokenWidth = measureTokenWidth(token, fontSize);
        if (token.style === 'code') {
          doc.setFillColor(241, 245, 249);
          doc.setDrawColor(226, 232, 240);
          doc.roundedRect(cursorX, y - fontSize * 0.34, tokenWidth, fontSize * 0.48, 0.8, 0.8, 'FD');
          applyTokenFont('code', fontSize);
          doc.setTextColor(30, 41, 59);
          doc.text(token.text, cursorX + 1.1, y);
        } else {
          applyTokenFont(token.style, fontSize);
          doc.setTextColor(textColor[0], textColor[1], textColor[2]);
          doc.text(token.text, cursorX, y);
        }
        cursorX += tokenWidth;
      }

      y += lineHeight;
    }
  };

  const renderCodeBlock = (language: string, code: string) => {
    const codeFontSize = 8.2;
    const codeLineHeight = 4.2;
    const padX = 4.5;
    const padY = 3.5;
    const headerHeight = language ? 5.8 : 0;
    const innerWidth = contentWidth - padX * 2;

    doc.setFont('courier', 'normal');
    doc.setFontSize(codeFontSize);

    const rawLines = (code || '').split('\n');
    const wrappedLines: string[] = [];
    for (const rawLine of rawLines) {
      if (rawLine.length === 0) {
        wrappedLines.push('');
        continue;
      }
      const split: string[] = doc.splitTextToSize(rawLine, innerWidth);
      wrappedLines.push(...split);
    }
    if (wrappedLines.length === 0) wrappedLines.push('');

    const totalHeight = headerHeight + padY * 2 + wrappedLines.length * codeLineHeight;
    const maxSinglePageBlock = (bottomLimit - margin) * 0.65;

    if (totalHeight <= maxSinglePageBlock && y + totalHeight > bottomLimit) {
      doc.addPage();
      y = margin;
    }

    let lineIdx = 0;
    let isFirstChunk = true;

    while (lineIdx < wrappedLines.length) {
      const chunkHeader = isFirstChunk ? headerHeight : 0;
      const minNeeded = chunkHeader + padY * 2 + codeLineHeight;
      ensureSpace(minNeeded);

      const availableLines = Math.max(
        1,
        Math.floor((bottomLimit - y - chunkHeader - padY * 2) / codeLineHeight)
      );
      const chunkLines = wrappedLines.slice(lineIdx, lineIdx + availableLines);
      const chunkHeight = chunkHeader + padY * 2 + chunkLines.length * codeLineHeight;

      doc.setFillColor(15, 23, 42);
      doc.setDrawColor(30, 41, 59);
      doc.roundedRect(margin, y, contentWidth, chunkHeight, 1.8, 1.8, 'FD');

      if (chunkHeader > 0) {
        doc.setFillColor(30, 41, 59);
        doc.roundedRect(margin, y, contentWidth, chunkHeader, 1.8, 1.8, 'F');
        doc.rect(margin, y + chunkHeader - 1.5, contentWidth, 1.5, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.2);
        doc.setTextColor(148, 163, 184);
        doc.text(language.toUpperCase(), margin + padX, y + 4.0);
      }

      doc.setFont('courier', 'normal');
      doc.setFontSize(codeFontSize);
      doc.setTextColor(226, 232, 240);

      let textY = y + chunkHeader + padY + 2.8;
      for (const codeLine of chunkLines) {
        if (codeLine.length > 0) {
          doc.text(codeLine, margin + padX, textY);
        }
        textY += codeLineHeight;
      }

      y += chunkHeight + 2.5;
      lineIdx += chunkLines.length;
      isFirstChunk = false;

      if (lineIdx < wrappedLines.length) {
        doc.addPage();
        y = margin;
      }
    }

    y += 1.5;
  };

  // ─── Document Header ──────────────────────────────────────────
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(79, 70, 229);
  doc.text('RELEARN.AI MASTER REFERENCE', margin, y);
  y += 7;

  const cleanTitle = sanitizePdfText(cheatSheet.title || 'Cheat Sheet');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17.5);
  doc.setTextColor(15, 23, 42);
  const titleLines: string[] = doc.splitTextToSize(cleanTitle, contentWidth);
  for (const titleLine of titleLines) {
    ensureSpace(8);
    doc.text(titleLine, margin, y);
    y += 7.2;
  }

  y += 1;
  doc.setDrawColor(79, 70, 229);
  doc.setLineWidth(0.6);
  doc.line(margin, y, margin + 28, y);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.25);
  doc.line(margin + 28, y, pageWidth - margin, y);
  y += 8;

  // ─── Sections ─────────────────────────────────────────────────
  for (const section of cheatSheet.sections || []) {
    ensureSpace(22);

    const headingText = sanitizePdfText(section.heading || 'Section').toUpperCase();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(79, 70, 229);
    const headingLines: string[] = doc.splitTextToSize(headingText, contentWidth);
    for (const hLine of headingLines) {
      ensureSpace(6);
      doc.text(hLine, margin, y);
      y += 5.2;
    }

    doc.setDrawColor(224, 231, 255);
    doc.setLineWidth(0.3);
    doc.line(margin, y - 1.8, pageWidth - margin, y - 1.8);
    y += 3;

    const blocks = parseMarkdownBlocks(section.content || '', section.heading);
    for (const block of blocks) {
      if (block.type === 'heading') {
        ensureSpace(10);
        const subSize = block.level === 1 ? 10.8 : block.level === 2 ? 10.2 : 9.7;
        renderInlineText(block.text, margin, contentWidth, {
          fontSize: subSize,
          lineHeight: 5.0,
          color: [30, 41, 59],
          baseStyle: 'bold',
        });
        y += 1.5;
      } else if (block.type === 'paragraph') {
        renderInlineText(block.text, margin, contentWidth, {
          fontSize: 9.5,
          lineHeight: 4.9,
          color: [51, 65, 85],
        });
        y += 2.5;
      } else if (block.type === 'list') {
        for (const item of block.items) {
          ensureSpace(6);
          const indentOffset = item.indent * 5;
          const markerX = margin + indentOffset;
          const textX = markerX + (block.ordered ? 6.5 : 5);
          const itemWidth = Math.max(40, pageWidth - margin - textX);

          if (block.ordered) {
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(9.2);
            doc.setTextColor(79, 70, 229);
            doc.text(item.marker || '1.', markerX, y);
          } else {
            doc.setFillColor(79, 70, 229);
            if (item.indent > 0) {
              doc.setDrawColor(100, 116, 139);
              doc.circle(markerX + 1.8, y - 1.1, 0.7, 'S');
            } else {
              doc.circle(markerX + 1.8, y - 1.1, 0.75, 'F');
            }
          }

          renderInlineText(item.text, textX, itemWidth, {
            fontSize: 9.4,
            lineHeight: 4.8,
            color: [51, 65, 85],
          });
          y += 1.2;
        }
        y += 2;
      } else if (block.type === 'code') {
        renderCodeBlock(block.language, block.code);
      } else if (block.type === 'hr') {
        ensureSpace(6);
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.25);
        doc.line(margin, y + 1, pageWidth - margin, y + 1);
        y += 5;
      }
    }

    y += 5;
  }

  // ─── Quick Reference & Formulas ───────────────────────────────
  if (cheatSheet.quickReference && cheatSheet.quickReference.length > 0) {
    ensureSpace(22);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(217, 119, 6);
    doc.text('QUICK REFERENCE & FORMULAS', margin, y);
    y += 4.5;

    doc.setDrawColor(254, 243, 199);
    doc.setLineWidth(0.35);
    doc.line(margin, y - 1.8, pageWidth - margin, y - 1.8);
    y += 2.5;

    for (const ref of cheatSheet.quickReference) {
      ensureSpace(7);
      doc.setFillColor(217, 119, 6);
      doc.circle(margin + 1.8, y - 1.1, 0.8, 'F');
      renderInlineText(ref, margin + 5.5, contentWidth - 5.5, {
        fontSize: 9.2,
        lineHeight: 4.8,
        color: [30, 41, 59],
      });
      y += 1.8;
    }

    y += 5;
  }

  // ─── Pitfalls to Avoid ────────────────────────────────────────
  if (cheatSheet.commonMistakes && cheatSheet.commonMistakes.length > 0) {
    ensureSpace(22);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(220, 38, 38);
    doc.text('PITFALLS TO AVOID', margin, y);
    y += 4.5;

    doc.setDrawColor(254, 226, 226);
    doc.setLineWidth(0.35);
    doc.line(margin, y - 1.8, pageWidth - margin, y - 1.8);
    y += 2.5;

    for (const mistake of cheatSheet.commonMistakes) {
      ensureSpace(7);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(220, 38, 38);
      doc.text('!', margin + 1.4, y);
      renderInlineText(mistake, margin + 5.5, contentWidth - 5.5, {
        fontSize: 9.2,
        lineHeight: 4.8,
        color: [51, 65, 85],
      });
      y += 1.8;
    }
  }

  // ─── Footer on Every Page ─────────────────────────────────────
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(margin, pageHeight - 14, pageWidth - margin, pageHeight - 14);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(`Page ${i} of ${totalPages}`, margin, pageHeight - 9.5);
    doc.text('ReLearn.ai Master Reference', pageWidth - margin, pageHeight - 9.5, {
      align: 'right',
    });
  }
}
