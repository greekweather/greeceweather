export const UNTITLED = "Χωρίς τίτλο";
export const UNNAMED = "Χωρίς όνομα";

/**
 * The name to show for something that may have none: a title left empty (or only spaces). Used
 * everywhere an item is named (lists, confirmations), so the same thing is always called the
 * same, instead of showing empty quotes.
 */
export function nameOrUntitled(value: string | null | undefined, fallback = UNTITLED): string {
	return (value ?? "").trim() || fallback;
}
