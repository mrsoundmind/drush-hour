// Story bodies are stored as plain text: paragraphs separated by a blank line, subheads starting "## ".
// Rendered as text nodes only, so nothing in a story can inject markup. Split the same way as the claim check
// splits it, so a subhead with its paragraph on the next line still shows as a subhead and a paragraph.
import { splitBlocks } from "@/lib/claude/passage-match";

export function StoryBody({ body }: { body: string }) {
  const blocks = splitBlocks(body);
  return (
    <div className="prose-story">
      {blocks.map((b, i) => (b.startsWith("## ") ? <h2 key={i}>{b.slice(3)}</h2> : <p key={i}>{b}</p>))}
    </div>
  );
}
