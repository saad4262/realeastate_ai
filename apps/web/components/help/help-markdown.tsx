import Link from 'next/link';
import { parseChatMarkdown, type InlineNode } from '@repo/core/markdown';
import { parseHelpReply } from '@repo/core/help/pages';

/**
 * A help article's or a help answer's Markdown, as a tree React escapes: text cannot become markup. Only a path in
 * `allowed` becomes a link; any other `[words](url)` stays as its words. No hooks, so pages and the chat both use it.
 */
function Linked({ value, allowed }: { value: string; allowed: ReadonlySet<string> }) {
  return (
    <>
      {parseHelpReply(value, allowed).map((s, i) =>
        s.href ? (
          <Link key={i} href={s.href} className="font-semibold text-brand underline underline-offset-2 hover:no-underline">
            {s.text}
          </Link>
        ) : (
          <span key={i}>{s.text}</span>
        ),
      )}
    </>
  );
}

function Inline({ nodes, allowed }: { nodes: InlineNode[]; allowed: ReadonlySet<string> }) {
  return (
    <>
      {nodes.map((node, i) => {
        if (node.type === 'bold') return <strong key={i} className="font-semibold text-ink"><Linked value={node.value} allowed={allowed} /></strong>;
        if (node.type === 'italic') return <em key={i}><Linked value={node.value} allowed={allowed} /></em>;
        if (node.type === 'code') return <code key={i} className="rounded bg-sunken px-1 py-0.5 text-[0.85em]">{node.value}</code>;
        return <Linked key={i} value={node.value} allowed={allowed} />;
      })}
    </>
  );
}

export function HelpMarkdown({ text, allowed, className = 'space-y-3' }: { text: string; allowed: ReadonlySet<string>; className?: string }) {
  return (
    <div className={className}>
      {parseChatMarkdown(text).map((block, i) => {
        if (block.type === 'list') {
          const List = block.ordered ? 'ol' : 'ul';
          return (
            <List key={i} className={`space-y-1.5 pl-5 ${block.ordered ? 'list-decimal' : 'list-disc'}`}>
              {block.items.map((item, j) => (
                <li key={j} className="pl-1">
                  <Inline nodes={item} allowed={allowed} />
                </li>
              ))}
            </List>
          );
        }
        if (block.type === 'heading') return <p key={i} className="font-semibold text-ink"><Inline nodes={block.content} allowed={allowed} /></p>;
        return <p key={i}><Inline nodes={block.content} allowed={allowed} /></p>;
      })}
    </div>
  );
}
