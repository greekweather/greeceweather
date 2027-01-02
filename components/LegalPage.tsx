import { readFile } from "node:fs/promises";
import { join } from "node:path";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

// The privacy policy and the terms are plain Markdown files in content/, so their text can be
// edited without touching any code.
export async function LegalPage({ file }: { file: "privacy.md" | "terms.md" }) {
	const text = await readFile(join(process.cwd(), "content", file), "utf8");

	return (
		<article className="article article-body container">
			<ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
		</article>
	);
}
