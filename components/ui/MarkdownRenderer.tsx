import React from 'react';

interface MarkdownRendererProps {
  text: string;
}

export function MarkdownRenderer({ text }: MarkdownRendererProps) {
  const lines = text.split('\n');
  const elements: React.ReactNode[] = [];
  
  let currentTableHeaders: string[] = [];
  let currentTableRows: string[][] = [];
  let isInTable = false;
  let isInList = false;
  let listItems: string[] = [];

  const renderTable = (headers: string[], rows: string[][], key: string) => {
    return (
      <div key={key} className="overflow-x-auto my-3 border border-white/[0.06] rounded-xl bg-white/[0.01]">
        <table className="min-w-full text-left font-medium border-collapse">
          <thead>
            <tr className="border-b border-white/[0.06] bg-white/[0.02] text-xs uppercase tracking-wider text-zinc-400">
              {headers.map((h, i) => (
                <th key={i} className="px-4 py-2.5 font-bold">{h.trim()}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.04]">
            {rows.map((row, rowIndex) => (
              <tr key={rowIndex} className="hover:bg-white/[0.01] transition-colors">
                {row.map((cell, cellIndex) => (
                  <td key={cellIndex} className="px-4 py-2.5 text-xs text-zinc-300 font-medium">{cell.trim()}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  const renderList = (items: string[], key: string) => {
    return (
      <ul key={key} className="list-disc pl-5 my-2 space-y-1 text-zinc-300 text-xs">
        {items.map((item, idx) => (
          <li key={idx}>{parseInlineMarkdown(item)}</li>
        ))}
      </ul>
    );
  };

  const parseInlineMarkdown = (str: string): React.ReactNode[] => {
    const parts: React.ReactNode[] = [];
    let remaining = str;
    let keyIdx = 0;

    while (remaining) {
      const boldMatch = remaining.match(/\*\*(.*?)\*\*/);
      const italicMatch = remaining.match(/\*(.*?)\*/);
      const codeMatch = remaining.match(/`(.*?)`/);

      let earliestMatch: { index: number; length: number; type: 'bold' | 'italic' | 'code'; content: string } | null = null;

      if (boldMatch && boldMatch.index !== undefined) {
        earliestMatch = { index: boldMatch.index, length: boldMatch[0].length, type: 'bold', content: boldMatch[1] };
      }
      if (italicMatch && italicMatch.index !== undefined) {
        if (!earliestMatch || italicMatch.index < earliestMatch.index) {
          earliestMatch = { index: italicMatch.index, length: italicMatch[0].length, type: 'italic', content: italicMatch[1] };
        }
      }
      if (codeMatch && codeMatch.index !== undefined) {
        if (!earliestMatch || codeMatch.index < earliestMatch.index) {
          earliestMatch = { index: codeMatch.index, length: codeMatch[0].length, type: 'code', content: codeMatch[1] };
        }
      }

      if (earliestMatch) {
        if (earliestMatch.index > 0) {
          parts.push(remaining.substring(0, earliestMatch.index));
        }
        if (earliestMatch.type === 'bold') {
          parts.push(<strong key={keyIdx++} className="font-bold text-white">{earliestMatch.content}</strong>);
        } else if (earliestMatch.type === 'italic') {
          parts.push(<em key={keyIdx++} className="italic text-zinc-200">{earliestMatch.content}</em>);
        } else if (earliestMatch.type === 'code') {
          parts.push(<code key={keyIdx++} className="font-mono bg-white/10 px-1 rounded text-zinc-100">{earliestMatch.content}</code>);
        }
        remaining = remaining.substring(earliestMatch.index + earliestMatch.length);
      } else {
        parts.push(remaining);
        break;
      }
    }
    return parts;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();

    // 1. Table Detection
    if (line.startsWith('|') && line.endsWith('|')) {
      if (isInList) {
        elements.push(renderList(listItems, `list-${i}`));
        listItems = [];
        isInList = false;
      }

      const isDelimiter = line.replace(/\|/g, '').replace(/-/g, '').replace(/:/g, '').trim() === '';
      
      if (isDelimiter) {
        isInTable = true;
        continue;
      }

      const cells = line.split('|').map(c => c.trim()).filter((_, idx, arr) => idx > 0 && idx < arr.length - 1);
      
      if (!isInTable) {
        currentTableHeaders = cells;
      } else {
        currentTableRows.push(cells);
      }
      continue;
    } else {
      if (isInTable) {
        elements.push(renderTable(currentTableHeaders, currentTableRows, `table-${i}`));
        currentTableHeaders = [];
        currentTableRows = [];
        isInTable = false;
      } else if (currentTableHeaders.length > 0) {
        const textVal = currentTableHeaders.join(' | ');
        elements.push(<p key={`p-header-${i}`} className="my-1 text-zinc-300 text-xs leading-relaxed">{parseInlineMarkdown(textVal)}</p>);
        currentTableHeaders = [];
      }
    }

    // 2. List Detection
    if (line.startsWith('* ') || line.startsWith('- ')) {
      isInList = true;
      listItems.push(line.substring(2));
      continue;
    } else {
      if (isInList) {
        elements.push(renderList(listItems, `list-${i}`));
        listItems = [];
        isInList = false;
      }
    }

    // 3. Horizontal Rules - Rendered as a styled border element rather than raw markdown
    if (line === '---' || line === '***' || line === '___') {
      elements.push(<hr key={`hr-${i}`} className="border-t border-white/[0.04] my-3" />);
      continue;
    }

    // 4. Headings - Styled beautifully without leading hashes
    if (line.startsWith('### ')) {
      elements.push(<h4 key={`h4-${i}`} className="text-xs font-bold text-white mt-3 mb-1 flex items-center gap-1.5">{parseInlineMarkdown(line.substring(4))}</h4>);
      continue;
    }
    if (line.startsWith('## ')) {
      elements.push(<h3 key={`h3-${i}`} className="text-sm font-bold text-white border-b border-white/[0.04] pb-1 mt-4 mb-2">{parseInlineMarkdown(line.substring(3))}</h3>);
      continue;
    }
    if (line.startsWith('# ')) {
      elements.push(<h2 key={`h2-${i}`} className="text-base font-bold text-emerald-400 mt-5 mb-2.5">{parseInlineMarkdown(line.substring(2))}</h2>);
      continue;
    }

    // 5. Normal paragraphs
    if (line) {
      elements.push(<p key={`p-${i}`} className="my-1.5 text-zinc-300 text-xs leading-relaxed">{parseInlineMarkdown(line)}</p>);
    } else {
      elements.push(<div key={`br-${i}`} className="h-1" />);
    }
  }

  // Flush remaining items
  if (isInTable) {
    elements.push(renderTable(currentTableHeaders, currentTableRows, 'table-final'));
  }
  if (isInList) {
    elements.push(renderList(listItems, 'list-final'));
  }

  return <div className="space-y-0.5">{elements}</div>;
}
