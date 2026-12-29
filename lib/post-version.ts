/**
 * A short fingerprint of an article's text. The editor sends the one it opened, so a save
 * cannot silently overwrite changes made meanwhile on another device.
 */
export function postVersion(title: string, description: string, content: string): string {
	const text = [title, description, content]
		.map((part) => part.replace(/\r\n?/g, "\n").trim())
		.join("\u0000");
	let hash = 2166136261;

	for (let i = 0; i < text.length; i++) {
		hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
	}

	return (hash >>> 0).toString(36);
}
