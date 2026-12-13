import React from 'react';
import { parseGuideContent } from '../i18n/guides';

function LinkedText({ text }) {
  const parts = [];
  const pattern = /(?:\[([^\]]+)\]\((https?:\/\/[^\s)]+)\))|(https?:\/\/[^\s]+)/g;
  let cursor = 0;
  let match;
  while ((match = pattern.exec(text))) {
    if (match.index > cursor) parts.push(text.slice(cursor, match.index));
    const href=match[2]||match[3];const label=match[1]||href;parts.push(<a key={`${match.index}-${href}`} href={href} target="_blank" rel="noreferrer">{label}</a>);
    cursor = pattern.lastIndex;
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts;
}

export function guideSummary(content, maxLength = 190) {
  const plain = String(content || '')
    .replace(/^#{2,3}\s+/gm, '')
    .replace(/^\s*(?:\d+\.|-)\s+/gm, '')
    .replace(/\[([^\]]+)\]\(https?:\/\/[^\s)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length > maxLength ? `${plain.slice(0, maxLength).trimEnd()}…` : plain;
}

export default function GuideArticle({ content }) {
  return <div className="guide-article">
    {parseGuideContent(content).map((block, index) => {
      if (block.type === 'heading') {
        const Tag = block.level === 2 ? 'h2' : 'h3';
        return <Tag key={index}>{block.text}</Tag>;
      }
      if (block.type === 'ordered' || block.type === 'unordered') {
        const Tag = block.type === 'ordered' ? 'ol' : 'ul';
        return <Tag key={index}>{block.items.map((item, itemIndex) => <li key={itemIndex}><LinkedText text={item}/></li>)}</Tag>;
      }
      return <p key={index}><LinkedText text={block.text}/></p>;
    })}
  </div>;
}
