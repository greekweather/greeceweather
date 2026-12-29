const PAGE = 1000;

/** Every row of a query: one request returns at most 1000. The query must be ordered. */
export async function fetchAll<Row, Failure>(
	page: (from: number, to: number) => PromiseLike<{ data: Row[] | null; error: Failure | null }>,
): Promise<{ data: Row[]; error: Failure | null }> {
	const rows: Row[] = [];

	for (let from = 0; ; from += PAGE) {
		const { data, error } = await page(from, from + PAGE - 1);

		if (error) return { data: rows, error };

		rows.push(...(data ?? []));

		if ((data?.length ?? 0) < PAGE) return { data: rows, error: null };
	}
}
