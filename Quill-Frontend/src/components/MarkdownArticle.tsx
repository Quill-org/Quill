import type { ReactNode } from "react";
import Link from "next/link";
import {
  isExternalMarkdownUrl,
  parseMarkdownBlocks,
  type MarkdownInlineNode,
} from "@/lib/markdown";

interface MarkdownArticleProps {
  markdown: string;
}

function renderInlines(nodes: MarkdownInlineNode[], keyPrefix: string): ReactNode[] {
  return nodes.map((node, index) => {
    const key = `${keyPrefix}-${index}`;
    switch (node.type) {
      case "text":
        return node.value;
      case "code":
        return (
          <code
            key={key}
            className="border border-[#E5E7EB] bg-[#FFFFFF] px-1.5 py-0.5 font-mono text-[14px] text-[#111827]"
          >
            {node.value}
          </code>
        );
      case "strong":
        return (
          <strong key={key} className="font-semibold text-[#111827]">
            {renderInlines(node.children, key)}
          </strong>
        );
      case "em":
        return (
          <em key={key} className="italic">
            {renderInlines(node.children, key)}
          </em>
        );
      case "link": {
        const className =
          "text-[#111827] underline underline-offset-4 decoration-[#D1D5DB] hover:text-[#2563EB] hover:decoration-[#2563EB] transition-colors";
        if (isExternalMarkdownUrl(node.href)) {
          return (
            <a
              key={key}
              href={node.href}
              target="_blank"
              rel="noopener noreferrer"
              className={className}
            >
              {node.label}
            </a>
          );
        }
        return (
          <Link key={key} href={node.href} className={className}>
            {node.label}
          </Link>
        );
      }
    }
  });
}

export function MarkdownArticle({ markdown }: MarkdownArticleProps) {
  const blocks = parseMarkdownBlocks(markdown);

  if (blocks.length === 0) {
    return (
      <p className="text-[16px] text-[#6B7280]">
        The full text for this article is currently unavailable.
      </p>
    );
  }

  return (
    <div className="space-y-6 text-[17px] leading-[1.78] text-[#111827]">
      {blocks.map((block, index) => {
        const key = `md-block-${index}`;
        switch (block.type) {
          case "heading": {
            if (block.level === 2) {
              return (
                <h2
                  key={key}
                  className="pt-4 font-serif text-[25px] sm:text-[28px] font-medium tracking-[-0.02em] text-[#111827] leading-[1.24]"
                >
                  {renderInlines(block.children, key)}
                </h2>
              );
            }
            if (block.level === 3) {
              return (
                <h3
                  key={key}
                  className="pt-2 font-serif text-[21px] sm:text-[23px] font-medium tracking-[-0.015em] text-[#111827] leading-[1.28]"
                >
                  {renderInlines(block.children, key)}
                </h3>
              );
            }
            return (
              <h4
                key={key}
                className="pt-1 font-serif text-[18px] sm:text-[19px] font-semibold text-[#111827] leading-[1.35]"
              >
                {renderInlines(block.children, key)}
              </h4>
            );
          }

          case "paragraph":
            return <p key={key}>{renderInlines(block.children, key)}</p>;

          case "blockquote":
            return (
              <blockquote
                key={key}
                className="border-l-2 border-[#2563EB] pl-5 italic text-[#374151] space-y-3"
              >
                {block.paragraphs.map((para, pIdx) => (
                  <p key={`${key}-p-${pIdx}`}>
                    {renderInlines(para, `${key}-p-${pIdx}`)}
                  </p>
                ))}
              </blockquote>
            );

          case "list": {
            const ListTag = block.ordered ? "ol" : "ul";
            return (
              <ListTag
                key={key}
                className={
                  block.ordered
                    ? "list-decimal pl-6 space-y-2.5"
                    : "list-disc pl-6 space-y-2.5"
                }
              >
                {block.items.map((item, itemIdx) => (
                  <li key={`${key}-li-${itemIdx}`}>
                    {renderInlines(item, `${key}-li-${itemIdx}`)}
                  </li>
                ))}
              </ListTag>
            );
          }

          case "code":
            return (
              <pre
                key={key}
                className="overflow-x-auto border border-[#E5E7EB] bg-[#FFFFFF] p-4 font-mono text-[14px] leading-relaxed text-[#111827]"
              >
                <code>{block.value}</code>
              </pre>
            );

          case "hr":
            return <hr key={key} className="my-6 border-0 border-t border-[#E5E7EB]" />;
        }
      })}
    </div>
  );
}
