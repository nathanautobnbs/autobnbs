// The newsletter's writing format: a small, safe Markdown subset. No HTML
// is ever passed through; everything is rendered as React elements
// (components/newsletter/IssueBody.tsx). Safe to import from the browser.
//
//   ## Heading            ### Smaller heading
//   - bullet              1. numbered
//   **bold**  *italic*    [link text](https://…)
//   ![description](image url)   on its own line
//   > quote
//   A blank line starts a new paragraph.

export type Inline =
  | { type: "text"; text: string }
  | { type: "bold"; children: Inline[] }
  | { type: "italic"; children: Inline[] }
  | { type: "link"; href: string; children: Inline[] };

export type Block =
  | { type: "heading"; level: 2 | 3; children: Inline[] }
  | { type: "paragraph"; children: Inline[] }
  | { type: "list"; ordered: boolean; items: Inline[][] }
  | { type: "quote"; children: Inline[] }
  | { type: "image"; src: string; alt: string };

// Links: web, email and the site's own pages.
export function safeHref(url: string): string | null {
  const u = url.trim();
  if (/^https?:\/\/[^\s<>"]+$/i.test(u)) return u;
  if (/^mailto:[^\s<>"@]+@[^\s<>"]+$/i.test(u)) return u;
  if (/^\/(?!\/)[^\s<>"]*$/.test(u)) return u;
  return null;
}

// Images: uploaded to the newsletter bucket (any https address is allowed
// here, but the site's Content Security Policy only loads images from the
// site itself, Supabase storage and Unsplash), or the site's own files.
export function safeImageSrc(url: string): string | null {
  const u = url.trim();
  if (/^https:\/\/[^\s<>"]+$/i.test(u)) return u;
  if (/^\/(?!\/)[^\s<>"]*$/.test(u)) return u;
  return null;
}

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let buffer = "";
  const flush = () => {
    if (buffer) out.push({ type: "text", text: buffer });
    buffer = "";
  };
  let i = 0;
  while (i < text.length) {
    const rest = text.slice(i);
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)/.exec(rest);
    if (link) {
      const href = safeHref(link[2]);
      flush();
      if (href) out.push({ type: "link", href, children: parseInline(link[1]) });
      else out.push(...parseInline(link[1]));
      i += link[0].length;
      continue;
    }
    const bold = /^\*\*(.+?)\*\*/.exec(rest);
    if (bold) {
      flush();
      out.push({ type: "bold", children: parseInline(bold[1]) });
      i += bold[0].length;
      continue;
    }
    const italic = /^\*([^*\s][^*]*?)\*/.exec(rest);
    if (italic) {
      flush();
      out.push({ type: "italic", children: parseInline(italic[1]) });
      i += italic[0].length;
      continue;
    }
    buffer += text[i];
    i++;
  }
  flush();
  return out;
}

export function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  let quote: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length) blocks.push({ type: "paragraph", children: parseInline(paragraph.join(" ")) });
    paragraph = [];
  };
  const flushList = () => {
    if (list) blocks.push({ type: "list", ordered: list.ordered, items: list.items.map(parseInline) });
    list = null;
  };
  const flushQuote = () => {
    if (quote.length) blocks.push({ type: "quote", children: parseInline(quote.join(" ")) });
    quote = [];
  };
  const flushAll = () => {
    flushParagraph();
    flushList();
    flushQuote();
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      flushAll();
      continue;
    }
    const heading = /^(#{2,3})\s+(.+)$/.exec(line) ?? /^#\s+(.+)$/.exec(line);
    if (heading) {
      flushAll();
      const level = heading.length === 3 && heading[1] === "###" ? 3 : 2;
      blocks.push({ type: "heading", level, children: parseInline(heading[heading.length - 1]) });
      continue;
    }
    const image = /^!\[([^\]]*)\]\(([^)\s]+)\)$/.exec(line);
    if (image) {
      flushAll();
      const src = safeImageSrc(image[2]);
      if (src) blocks.push({ type: "image", src, alt: image[1].trim() });
      continue;
    }
    const bullet = /^[-*•]\s+(.+)$/.exec(line);
    const numbered = /^\d+[.)]\s+(.+)$/.exec(line);
    if (bullet || numbered) {
      flushParagraph();
      flushQuote();
      const ordered = !!numbered;
      if (list && list.ordered !== ordered) flushList();
      if (!list) list = { ordered, items: [] };
      list.items.push((bullet ?? numbered)![1]);
      continue;
    }
    const q = /^>\s?(.*)$/.exec(line);
    if (q) {
      flushParagraph();
      flushList();
      quote.push(q[1]);
      continue;
    }
    // A line under a list item that isn't a new item continues it.
    if (list) {
      list.items[list.items.length - 1] += ` ${line}`;
      continue;
    }
    flushQuote();
    paragraph.push(line);
  }
  flushAll();
  return blocks;
}

// Plain text, for emails' previews and page descriptions.
export function plainText(inlines: Inline[]): string {
  return inlines.map((n) => (n.type === "text" ? n.text : plainText(n.children))).join("");
}
