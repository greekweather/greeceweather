import { PageJump } from "@/components/admin/PageJump";
import { PageSizeSelect } from "@/components/admin/PageSizeSelect";
import { PAGE_SIZE_OPTIONS } from "@/lib/page-size-shared";
import { pageWindow } from "@/lib/pagination";

// stands for the page number in the address the "…" field opens
const PAGE_TOKEN = 987654321;

// Page links under an admin list. `href(n)` builds the link for page n, so each list keeps
// its own filters and sorting when the page changes.
export function Pagination({
	page,
	pages,
	total,
	from,
	to,
	pageSize,
	href,
}: {
	page: number;
	pages: number;
	total: number;
	from: number;
	to: number;
	pageSize: number;
	href: (page: number) => string;
}) {
	if (total === 0) return null;

	return (
		<nav className="admin-pager" aria-label="Σελίδες">
			<div className="admin-pager-info">
				<p className="admin-pager-summary">
					{from}–{to} από {total}
				</p>

				<PageSizeSelect
					size={pageSize}
					options={[...new Set<number>([...PAGE_SIZE_OPTIONS, pageSize])].sort((a, b) => a - b)}
					firstPageHref={href(1)}
				/>
			</div>

			{pages > 1 && (
				<ul>
					<li>
						{page > 1 ? (
							<a href={href(1)} rel="first" aria-label="Πρώτη σελίδα">
								«
							</a>
						) : (
							<span className="disabled" aria-hidden="true">
								«
							</span>
						)}
					</li>

					<li>
						{page > 1 ? (
							<a href={href(page - 1)} rel="prev" aria-label="Προηγούμενη σελίδα">
								←
							</a>
						) : (
							<span className="disabled" aria-hidden="true">
								←
							</span>
						)}
					</li>

					{pageWindow(page, pages).map((n, index) => (
						<li key={n ?? `gap-${index}`}>
							{n === null ? (
								<PageJump pages={pages} pattern={href(PAGE_TOKEN)} token={PAGE_TOKEN} />
							) : n === page ? (
								<span className="current" aria-current="page">
									{n}
								</span>
							) : (
								<a href={href(n)}>{n}</a>
							)}
						</li>
					))}

					<li>
						{page < pages ? (
							<a href={href(page + 1)} rel="next" aria-label="Επόμενη σελίδα">
								→
							</a>
						) : (
							<span className="disabled" aria-hidden="true">
								→
							</span>
						)}
					</li>

					<li>
						{page < pages ? (
							<a href={href(pages)} rel="last" aria-label="Τελευταία σελίδα">
								»
							</a>
						) : (
							<span className="disabled" aria-hidden="true">
								»
							</span>
						)}
					</li>
				</ul>
			)}
		</nav>
	);
}
