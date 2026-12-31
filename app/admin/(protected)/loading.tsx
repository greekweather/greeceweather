// shown the moment an admin page is tapped, while the server is still preparing it
export default function AdminLoading() {
	return (
		<div className="page-skeleton" role="status" aria-label="Φόρτωση">
			<span />
			<span />
			<span />
			<span />
		</div>
	);
}
