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
      case "del":
        return (
          <del key={key} className="line-through text-[#6B7280]">
            {renderInlines(node.children, key)}
          </del>
        );
      case "underline":
        return (
          <span
            key={key}
            className="underline underline-offset-4 decoration-[#9CA3AF]"
          >
            {renderInlines(node.children, key)}
          </span>
        );
      case "image":
        return (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={key}
            src={node.src}
            alt={node.alt || "Embedded article image"}
            loading="lazy"
            className="inline-block max-h-14 w-auto rounded-[4px] border border-[#E5E7EB] align-middle"
          />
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

          case "figure":
            return (
              <figure
                key={key}
                className="my-6 overflow-hidden rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF]"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={block.src}
                  alt={block.alt || "Article visual"}
                  loading="lazy"
                  className="w-full max-h-[540px] object-cover"
                />
                {block.alt && (
                  <figcaption className="border-t border-[#E5E7EB] bg-[#FAFAF9] px-4 py-2.5 text-[13px] text-[#6B7280]">
                    {block.alt}
                  </figcaption>
                )}
              </figure>
            );

          case "table": {
            const alignClass = (align: "left" | "center" | "right") =>
              align === "center"
                ? "text-center"
                : align === "right"
                  ? "text-right"
                  : "text-left";
            return (
              <div
                key={key}
                className="my-6 overflow-x-auto rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF]"
              >
                <table className="w-full border-collapse text-[15px] leading-relaxed">
                  <thead className="border-b border-[#E5E7EB] bg-[#FAFAF9]">
                    <tr>
                      {block.headers.map((cell, cIdx) => (
                        <th
                          key={`${key}-h-${cIdx}`}
                          className={`px-4 py-3 font-semibold text-[#111827] ${alignClass(
                            block.alignments[cIdx] ?? "left"
                          )}`}
                        >
                          {renderInlines(cell, `${key}-h-${cIdx}`)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB]">
                    {block.rows.map((row, rIdx) => (
                      <tr key={`${key}-r-${rIdx}`} className="bg-[#FFFFFF]">
                        {row.map((cell, cIdx) => (
                          <td
                            key={`${key}-r-${rIdx}-c-${cIdx}`}
                            className={`px-4 py-3 text-[#111827] ${alignClass(
                              block.alignments[cIdx] ?? "left"
                            )}`}
                          >
                            {renderInlines(cell, `${key}-r-${rIdx}-c-${cIdx}`)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          }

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
