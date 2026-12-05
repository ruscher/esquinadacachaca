/**
 * Renders the small markup admins write in long text fields to safe HTML.
 * Everything is escaped first; only these constructs become tags:
 *   blank line = paragraph, "## " / "### " = headings, "- " = list item,
 *   "> " = quote, **bold**, *italic*, [text](https://…, /path or mailto:…).
 */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

const SAFE_HREF = /^(https:\/\/|mailto:|\/(?!\/))/;

function inline(text: string): string {
  return escapeHtml(text)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>")
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (match, label: string, href: string) => {
      const decoded = href.replace(/&#38;/g, "&");
      if (!SAFE_HREF.test(decoded)) return match;
      const external = decoded.startsWith("https://");
      return `<a href="${href}"${external ? ' rel="noopener noreferrer" target="_blank"' : ""}>${label}</a>`;
    });
}

export function renderRichText(source: string): string {
  const blocks = source
    .replace(/\r\n?/g, "\n")
    .trim()
    .split(/\n{2,}/);
  return blocks
    .map((block) => {
      const lines = block.split("\n");
      if (lines.every((line) => line.startsWith("- "))) {
        return `<ul>${lines.map((line) => `<li>${inline(line.slice(2))}</li>`).join("")}</ul>`;
      }
      if (lines.every((line) => line.startsWith("> "))) {
        return `<blockquote><p>${lines.map((line) => inline(line.slice(2))).join("<br>")}</p></blockquote>`;
      }
      if (block.startsWith("### ")) return `<h3>${inline(block.slice(4))}</h3>`;
      if (block.startsWith("## ")) return `<h2>${inline(block.slice(3))}</h2>`;
      return `<p>${lines.map(inline).join("<br>")}</p>`;
    })
    .join("\n");
}

/** Plain text for meta descriptions and excerpts. */
export function plainText(source: string, maxLength = 160): string {
  const text = source
    .replace(/^(#{2,3}|-|>) /gm, "")
    .replace(/\*\*?(.+?)\*\*?/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  return text.length <= maxLength ? text : `${text.slice(0, maxLength - 1).replace(/\s+\S*$/, "")}…`;
}
