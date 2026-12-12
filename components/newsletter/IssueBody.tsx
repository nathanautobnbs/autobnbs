import { Fragment } from "react";
import Link from "next/link";
import { parseMarkdown, type Inline } from "@/lib/newsletter/markdown";

// An issue's body (lib/newsletter/markdown.ts), the same everywhere it's
// read: the dashboard, /newsletter and the admin preview.

function Inlines({ nodes }: { nodes: Inline[] }) {
  return (
    <>
      {nodes.map((n, i) => {
        if (n.type === "text") return <Fragment key={i}>{n.text}</Fragment>;
        if (n.type === "bold")
          return (
            <strong key={i} className="font-semibold text-gray-900">
              <Inlines nodes={n.children} />
            </strong>
          );
        if (n.type === "italic")
          return (
            <em key={i}>
              <Inlines nodes={n.children} />
            </em>
          );
        const className = "font-medium text-pink-700 underline underline-offset-2 hover:text-pink-800 break-words";
        return n.href.startsWith("/") ? (
          <Link key={i} href={n.href} className={className}>
            <Inlines nodes={n.children} />
          </Link>
        ) : (
          <a key={i} href={n.href} className={className} target="_blank" rel="noopener noreferrer nofollow">
            <Inlines nodes={n.children} />
          </a>
        );
      })}
    </>
  );
}

export default function IssueBody({ body }: { body: string }) {
  const blocks = parseMarkdown(body);
  return (
    <div className="space-y-4 text-[15px] leading-7 text-gray-700">
      {blocks.map((b, i) => {
        switch (b.type) {
          case "heading":
            return b.level === 2 ? (
              <h3 key={i} className="pt-2 font-display text-lg font-bold text-gray-900">
                <Inlines nodes={b.children} />
              </h3>
            ) : (
              <h4 key={i} className="pt-1 font-display text-base font-semibold text-gray-900">
                <Inlines nodes={b.children} />
              </h4>
            );
          case "paragraph":
            return (
              <p key={i}>
                <Inlines nodes={b.children} />
              </p>
            );
          case "quote":
            return (
              <blockquote key={i} className="border-l-4 border-pink-200 pl-4 italic text-gray-600">
                <Inlines nodes={b.children} />
              </blockquote>
            );
          case "list": {
            const Tag = b.ordered ? "ol" : "ul";
            return (
              <Tag key={i} className={`space-y-1.5 pl-5 ${b.ordered ? "list-decimal" : "list-disc"} marker:text-gray-400`}>
                {b.items.map((item, j) => (
                  <li key={j} className="pl-1">
                    <Inlines nodes={item} />
                  </li>
                ))}
              </Tag>
            );
          }
          case "image":
            return (
              // Pictures come from the newsletter bucket at any size.
              // eslint-disable-next-line @next/next/no-img-element
              <img key={i} src={b.src} alt={b.alt} loading="lazy" className="h-auto w-full rounded-xl border border-gray-100" />
            );
        }
      })}
    </div>
  );
}
