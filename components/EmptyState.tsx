// The box shown instead of a list when there is nothing to list. One look everywhere (admin
// lists and the public pages), complete on its own, so it never looks like a half-drawn table.
export function EmptyState({ children, hint }: { children: React.ReactNode; hint?: string }) {
	return (
		<div className="empty-state" role="status">
			<p>
				<strong>{children}</strong>
			</p>

			{hint && <p>{hint}</p>}
		</div>
	);
}
