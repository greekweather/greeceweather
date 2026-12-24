"use client";

import { useEffect, useMemo, useRef, useState } from "react";

const categoryOptions = [
	{ label: "Όλα", value: "all", tags: [] },
	{ label: "Προγνώσεις", value: "forecasts", tags: ["προγνώσεις"] },
	{ label: "Αναλύσεις", value: "analysis", tags: ["αναλύσεις"] },
	{
		label: "Μεσοπρόθεσμες & Μακροπρόθεσμες Τάσεις",
		value: "trends",
		tags: ["μεσοπρόθεσμες εκτιμήσεις", "μακροπρόθεσμες εκτιμήσεις"],
	},
];

const sortOptions = [
	{ label: "Νεότερα", value: "newest" },
	{ label: "Παλαιότερα", value: "oldest" },
];

type OpenDropdown = "tag" | "sort" | null;

export function PostsFilter({ tags }: { tags: string[] }) {
	const [category, setCategory] = useState("all");
	const [tag, setTag] = useState("all");
	const [sort, setSort] = useState("newest");
	const [search, setSearch] = useState("");
	const [appliedSearch, setAppliedSearch] = useState("");
	const [mode, setMode] = useState({
		matchCase: false,
		word: false,
		phrase: false,
		accents: false,
	});
	const [openDropdown, setOpenDropdown] = useState<OpenDropdown>(null);

	const filterRef = useRef<HTMLDivElement>(null);
	const restored = useRef(false);

	// Coming back (browser Back) shows the page again with the filters it had: they live in
	// the address, which the browser keeps in its history entry.
	useEffect(() => {
		const params = new URLSearchParams(window.location.search);
		const wantedCategory = params.get("cat");
		const wantedSort = params.get("sort");

		if (wantedCategory && categoryOptions.some((o) => o.value === wantedCategory)) {
			setCategory(wantedCategory);
		}

		if (params.get("tag")) setTag(params.get("tag") as string);
		if (wantedSort && sortOptions.some((o) => o.value === wantedSort)) setSort(wantedSort);

		const q = params.get("q") ?? "";

		setSearch(q);
		setAppliedSearch(q);
		restored.current = true;
	}, []);

	useEffect(() => {
		if (!restored.current) return;

		const params = new URLSearchParams();

		if (category !== "all") params.set("cat", category);
		if (tag !== "all") params.set("tag", tag);
		if (sort !== "newest") params.set("sort", sort);
		if (appliedSearch.trim()) params.set("q", appliedSearch.trim());

		const query = params.toString();
		const url = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;

		if (url !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
			window.history.replaceState(window.history.state, "", url);
		}
	}, [category, tag, sort, appliedSearch]);

	const tagOptions = useMemo(
		() =>
			tags.map((x) => ({
				label: x,
				value: x.toLocaleLowerCase("el-GR"),
			})),
		[tags],
	);

	useEffect(() => {
		const timeout = window.setTimeout(() => {
			setAppliedSearch(search);
		}, 500);

		return () => window.clearTimeout(timeout);
	}, [search]);

	useEffect(() => {
		filterCards(category, tag, sort, appliedSearch, mode);
	}, [category, tag, sort, appliedSearch, mode]);

	useEffect(() => {
		if (!openDropdown) return;

		function handleClickOutside(event: MouseEvent) {
			const target = event.target as Node;

			if (filterRef.current && !filterRef.current.contains(target)) {
				setOpenDropdown(null);
			}
		}

		function handleScroll() {
			setOpenDropdown(null);
		}

		document.addEventListener("mousedown", handleClickOutside);
		window.addEventListener("scroll", handleScroll, {
			passive: true,
		});

		return () => {
			document.removeEventListener("mousedown", handleClickOutside);
			window.removeEventListener("scroll", handleScroll);
		};
	}, [openDropdown]);

	const selectedTagLabel =
		tag === "all"
			? "Όλες οι ετικέτες"
			: tagOptions.find((option) => option.value === tag)?.label || "Όλες οι ετικέτες";

	const selectedSortLabel =
		sortOptions.find((option) => option.value === sort)?.label || "Νεότερα";

	return (
		<>
			<div className="post-categories" role="tablist" aria-label="Κατηγορίες άρθρων">
				{categoryOptions.map((option) => (
					<button
						key={option.value}
						type="button"
						className={category === option.value ? "active" : ""}
						onClick={() => setCategory(option.value)}
					>
						{option.label}
					</button>
				))}
			</div>

			<fieldset className="search-options">
				<legend>Επιλογές αναζήτησης</legend>
				{(
					[
						["matchCase", "Πεζά/κεφαλαία"],
						["accents", "Με τόνους"],
						["word", "Ολόκληρες λέξεις"],
						["phrase", "Ακριβής φράση"],
					] as const
				).map(([key, label]) => (
					<label key={key}>
						<input
							type="checkbox"
							checked={mode[key]}
							onChange={(e) => setMode({ ...mode, [key]: e.target.checked })}
						/>{" "}
						{label}
					</label>
				))}
			</fieldset>

			<div className="article-filters" ref={filterRef}>
				<label className="article-search">
					<span>Αναζήτηση άρθρων</span>

					<input
						type="search"
						value={search}
						onChange={(e) => setSearch(e.target.value)}
						placeholder="Αναζήτηση με βάση τον τίτλο..."
					/>
				</label>

				<div className="tag-filter">
					<span>Ετικέτα</span>

					<button
						type="button"
						className="tag-dropdown-trigger"
						aria-expanded={openDropdown === "tag"}
						onClick={() => setOpenDropdown((current) => (current === "tag" ? null : "tag"))}
					>
						<span>{selectedTagLabel}</span>

						<span
							className={`tag-dropdown-arrow ${openDropdown === "tag" ? "open" : ""}`}
							aria-hidden="true"
						>
							⌄
						</span>
					</button>

					<div className={`tag-dropdown-menu ${openDropdown === "tag" ? "open" : ""}`}>
						<button
							type="button"
							className={tag === "all" ? "active" : ""}
							onClick={() => {
								setTag("all");
								setOpenDropdown(null);
							}}
						>
							Όλες οι ετικέτες
						</button>

						{tagOptions.map((option) => (
							<button
								key={option.value}
								type="button"
								className={tag === option.value ? "active" : ""}
								onClick={() => {
									setTag(option.value);
									setOpenDropdown(null);
								}}
							>
								{option.label}
							</button>
						))}
					</div>
				</div>

				<div className="tag-filter">
					<span>Ταξινόμηση</span>

					<button
						type="button"
						className="tag-dropdown-trigger"
						aria-expanded={openDropdown === "sort"}
						onClick={() => setOpenDropdown((current) => (current === "sort" ? null : "sort"))}
					>
						<span>{selectedSortLabel}</span>

						<span
							className={`tag-dropdown-arrow ${openDropdown === "sort" ? "open" : ""}`}
							aria-hidden="true"
						>
							⌄
						</span>
					</button>

					<div className={`tag-dropdown-menu ${openDropdown === "sort" ? "open" : ""}`}>
						{sortOptions.map((option) => (
							<button
								key={option.value}
								type="button"
								className={sort === option.value ? "active" : ""}
								onClick={() => {
									setSort(option.value);
									setOpenDropdown(null);
								}}
							>
								{option.label}
							</button>
						))}
					</div>
				</div>
			</div>
		</>
	);
}

function filterCards(
	category: string,
	tag: string,
	sort: string,
	search: string,
	mode: { matchCase: boolean; word: boolean; phrase: boolean; accents: boolean },
) {
	const grid = document.getElementById("articles-grid");

	if (!grid) return;

	const cards = Array.from(grid.children) as HTMLElement[];

	cards
		.sort((a, b) => {
			const da = Number(a.dataset.date || 0);
			const db = Number(b.dataset.date || 0);

			if (sort === "oldest") {
				return da - db;
			}

			return db - da;
		})
		.forEach((el) => {
			grid.appendChild(el);
		});

	const fold = (text: string) => {
		let out = text.normalize("NFD");
		if (!mode.accents) out = out.replace(/\p{Diacritic}/gu, "");
		if (!mode.matchCase) out = out.toLocaleLowerCase("el-GR").replace(/ς/g, "σ");
		return out.normalize("NFC");
	};
	const query = fold(search.trim());
	const terms = mode.phrase ? [query] : query.split(/\s+/);
	const matches = (title: string) =>
		!query ||
		terms.every((term) => {
			if (!mode.word) return title.includes(term);
			const safe = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
			return new RegExp(`(?<![\\p{L}\\p{N}])${safe}(?![\\p{L}\\p{N}])`, "u").test(title);
		});

	const selectedCategory = categoryOptions.find((option) => option.value === category);

	const categoryTags = selectedCategory?.tags.map((x) => x.toLocaleLowerCase("el-GR")) ?? [];

	cards.forEach((el) => {
		const tags = (el.dataset.tags || "")
			.split("|")
			.filter(Boolean)
			.map((x) => x.trim().toLocaleLowerCase("el-GR"));

		const title = fold(el.dataset.title || "");

		const matchesCategory =
			category === "all" || categoryTags.some((categoryTag) => tags.includes(categoryTag));

		const matchesTag = tag === "all" || tags.includes(tag);

		const matchesSearch = matches(title);

		el.hidden = !matchesCategory || !matchesTag || !matchesSearch;
	});
}
