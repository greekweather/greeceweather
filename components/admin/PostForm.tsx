"use client";

import { unstable_rethrow } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { deletePostAction } from "@/app/actions";
import { DeleteConfirmButton } from "@/components/admin/DeleteConfirmButton";
import { ImagePicker } from "@/components/admin/ImagePicker";
import { PostPreview } from "@/components/admin/PostPreview";
import { PostsListLink } from "@/components/admin/PostsListLink";
import { PushNote, PushOption } from "@/components/admin/PushOption";
import { TagPicker } from "@/components/admin/TagPicker";
import { applyAlts, imagesNeedingAlt, needsAlt } from "@/lib/alt-text";
import { postVersion } from "@/lib/post-version";
import { greeklishSlug, imageNameFromUrl } from "@/lib/slug";

type FormPost = {
	id?: string;
	title: string;
	slug: string;
	description: string;
	content: string;
	image_url: string;
	image_alt: string;
	image_caption?: string;
	tag_ids: string[];
	published: boolean;
	published_at: string;
	push_enabled?: boolean;
	push_sent?: boolean;
};

type LocalCopy = {
	title: string;
	slug: string;
	description: string;
	content: string;
	image_url: string;
	image_alt: string;
	image_caption: string;
	tag_ids: string[];
	at: string;
};

function localKey(id: string | undefined) {
	return `greeceweather:post-draft:${id ?? "new"}`;
}

type SaveOutcome = undefined | { push?: string; error?: string; version?: string; id?: string };

// A Greek description of an image, or "" if none could be made (no key, offline, odd format).
async function fetchAlt(url: string): Promise<string> {
	try {
		const response = await fetch("/api/admin/alt-text", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ url }),
		});
		const body = (await response.json()) as { alt?: string };

		return response.ok ? (body.alt ?? "") : "";
	} catch {
		return "";
	}
}

// Fills the alt texts still missing, three images at a time, in what is about to be saved.
async function fillAlts(formData: FormData) {
	const content = String(formData.get("content") ?? "");
	const cover = String(formData.get("image_url") ?? "").trim();
	const coverNeeds = cover && needsAlt(String(formData.get("image_alt") ?? ""), cover);
	const urls = [...new Set([...imagesNeedingAlt(content), ...(coverNeeds ? [cover] : [])])];
	const alts: Record<string, string> = {};

	for (let i = 0; i < urls.length; i += 3) {
		await Promise.all(
			urls.slice(i, i + 3).map(async (url) => {
				const alt = await fetchAlt(url);
				if (alt) alts[url] = alt;
			}),
		);
	}

	formData.set("content", applyAlts(content, alts));
	if (coverNeeds && alts[cover]) formData.set("image_alt", alts[cover]);

	return { alts, coverAlt: coverNeeds ? (alts[cover] ?? "") : "" };
}

type DeviceLines = { phone: number; desktop: number };

// Says WHERE the text is too long: on a small phone, on a computer, or on both.
function tooLongMessage(subject: string, lines: DeviceLines, consequence: string) {
	const phone = lines.phone > 3;
	const desktop = lines.desktop > 3;
	const detail = `(κινητό ${lines.phone} γραμμές, υπολογιστής ${lines.desktop})`;

	if (phone && desktop) {
		return `${subject} ξεπερνά τις 3 γραμμές στο κινητό και στον υπολογιστή ${detail} και ${consequence}.`;
	}

	if (phone) {
		return `${subject} ξεπερνά τις 3 γραμμές μόνο σε μικρό κινητό (360px) ${detail}: εκεί ${consequence}. Στον υπολογιστή χωράει.`;
	}

	return `${subject} ξεπερνά τις 3 γραμμές μόνο στον υπολογιστή ${detail}: εκεί ${consequence}. Στο κινητό χωράει.`;
}

// Orange: too long on one kind of screen only. Dark red: too long on both.
function severityClass(lines: DeviceLines) {
	const phone = lines.phone > 3;
	const desktop = lines.desktop > 3;

	if (phone && desktop) return "warn-full";

	return phone || desktop ? "warn-partial" : "";
}

function countRenderedLines(element: HTMLElement) {
	const textNode = element.firstChild;

	if (!textNode?.textContent?.trim()) {
		return 0;
	}

	const range = document.createRange();
	range.selectNodeContents(textNode);

	const lineTops = new Set<number>();

	for (const rect of Array.from(range.getClientRects())) {
		if (rect.width > 0 && rect.height > 0) {
			lineTops.add(Math.round(rect.top));
		}
	}

	return lineTops.size;
}

export function PostForm({
	post,
	action,
	availableTags,
}: {
	post?: FormPost;
	action: (formData: FormData) => Promise<SaveOutcome>;
	availableTags: {
		id: string;
		name: string;
	}[];
}) {
	const [imageUrl, setImageUrl] = useState(post?.image_url ?? "");
	const [imageAlt, setImageAlt] = useState(post?.image_alt ?? "");
	const [imageCaption, setImageCaption] = useState(post?.image_caption ?? "");
	const [title, setTitle] = useState(post?.title ?? "");
	const [description, setDescription] = useState(post?.description ?? "");
	const [content, setContent] = useState(post?.content ?? "");
	const [slug, setSlug] = useState(post?.slug ?? "");
	const [selectedTagIds, setSelectedTagIds] = useState<string[]>(post?.tag_ids ?? []);

	// how many lines the text takes on a small phone and on a computer (the card is narrower on
	// a phone, so the same text can need more lines there)
	const [titleLines, setTitleLines] = useState({ phone: 0, desktop: 0 });
	const [descriptionLines, setDescriptionLines] = useState({ phone: 0, desktop: 0 });
	const titleTooLong = titleLines.phone > 3 || titleLines.desktop > 3;
	const descriptionTooLong = descriptionLines.phone > 3 || descriptionLines.desktop > 3;
	const [slugIsInvalid, setSlugIsInvalid] = useState(false);
	const [publishAttempted, setPublishAttempted] = useState(false);
	const [showPreview, setShowPreview] = useState(false);
	const [draftId, setDraftId] = useState<string | null>(post?.id ?? null);
	const [published, setPublished] = useState(post?.published ?? false);
	const [publishedAt, setPublishedAt] = useState(post?.published_at ?? "");
	const [pushEnabled, setPushEnabled] = useState(post?.push_enabled ?? true);
	const [pushNote, setPushNote] = useState("");

	// The editor stays open after saving, and React then puts every field that is not controlled
	// back to the value it had when the page opened: "published" unticked, the date empty. These
	// two are kept in state, which follows the saved version whenever it changes.
	useEffect(() => setPublished(post?.published ?? false), [post?.published]);
	useEffect(() => setPublishedAt(post?.published_at ?? ""), [post?.published_at]);
	useEffect(() => setPushEnabled(post?.push_enabled ?? true), [post?.push_enabled]);
	const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
	const [recovered, setRecovered] = useState<LocalCopy | null>(null);
	const [saveError, setSaveError] = useState("");
	const [submitting, startSubmit] = useTransition();
	// the text this editor started from, to notice a change made elsewhere meanwhile
	const [baseVersion, setBaseVersion] = useState(() =>
		postVersion(post?.title ?? "", post?.description ?? "", post?.content ?? ""),
	);
	const [justSaved, setJustSaved] = useState(false);

	const measureGridRef = useRef<HTMLDivElement>(null);
	const phoneTitleRef = useRef<HTMLHeadingElement>(null);
	const phoneDescriptionRef = useRef<HTMLParagraphElement>(null);
	const desktopTitleRef = useRef<HTMLHeadingElement>(null);
	const desktopDescriptionRef = useRef<HTMLParagraphElement>(null);

	const measureLines = useCallback(() => {
		const lines = (element: HTMLElement | null) => (element ? countRenderedLines(element) : 0);

		setTitleLines({
			phone: lines(phoneTitleRef.current),
			desktop: lines(desktopTitleRef.current),
		});
		setDescriptionLines({
			phone: lines(phoneDescriptionRef.current),
			desktop: lines(desktopDescriptionRef.current),
		});
	}, []);

	// Measure again whenever the text changes. The resize observers below are not enough:
	// the real card clips the description at 3 lines, so its box stops growing and no
	// resize event arrives once the text goes past that.
	// biome-ignore lint/correctness/useExhaustiveDependencies: title and description are the triggers
	useEffect(() => {
		const frame = requestAnimationFrame(measureLines);

		return () => cancelAnimationFrame(frame);
	}, [title, description, measureLines]);

	useEffect(() => {
		const frame = requestAnimationFrame(measureLines);

		const resizeObserver = new ResizeObserver(() => {
			requestAnimationFrame(measureLines);
		});

		if (measureGridRef.current) {
			resizeObserver.observe(measureGridRef.current);
		}

		for (const element of [
			phoneTitleRef.current,
			phoneDescriptionRef.current,
			desktopTitleRef.current,
			desktopDescriptionRef.current,
		]) {
			if (element) resizeObserver.observe(element);
		}

		window.addEventListener("resize", measureLines);

		return () => {
			cancelAnimationFrame(frame);
			resizeObserver.disconnect();
			window.removeEventListener("resize", measureLines);
		};
	}, [measureLines]);

	useEffect(() => {
		const timer = window.setTimeout(() => {
			setSlugIsInvalid(slug.trim().length > 0 && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug));
		}, 500);

		return () => window.clearTimeout(timer);
	}, [slug]);

	const snapshot = useCallback(
		() => ({
			title,
			slug,
			description,
			content,
			image_url: imageUrl,
			image_alt: imageAlt,
			image_caption: imageCaption,
			tag_ids: selectedTagIds,
			// the date and the notification tick are saved with the draft too: without them a draft
			// that was never saved by hand came back with no date and with the tick on
			published_at: publishedAt,
			push_enabled: pushEnabled,
		}),
		[
			title,
			slug,
			description,
			content,
			imageUrl,
			imageAlt,
			imageCaption,
			selectedTagIds,
			publishedAt,
			pushEnabled,
		],
	);

	const autoAltRef = useRef("");
	const initialRef = useRef(JSON.stringify(snapshot()));
	const lastSavedRef = useRef(initialRef.current);
	const draftIdRef = useRef(draftId);
	const submittingRef = useRef(false);
	const savingRef = useRef(false);
	const snapshotRef = useRef(snapshot);
	const saveNowRef = useRef<(keepalive?: boolean) => Promise<void>>(async () => {});

	snapshotRef.current = snapshot;

	draftIdRef.current = draftId;

	// Unpublished posts (and new ones) are saved to the server as a draft in the background.
	// A published post is never changed behind your back: its edits are kept only in this
	// browser, and offered back if you return without saving.
	const canAutosaveToServer = !published && !post?.published;

	const saveNow = useCallback(
		async (keepalive = false) => {
			const current = JSON.stringify(snapshot());

			if (current === lastSavedRef.current || submittingRef.current || savingRef.current) return;

			const data = snapshot();
			const empty = !data.title.trim() && !data.content.trim() && !data.description.trim();

			if (empty && !draftIdRef.current) return;

			savingRef.current = true;
			setSaveState("saving");

			try {
				const response = await fetch("/api/admin/post-autosave", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ id: draftIdRef.current, ...data }),
					keepalive,
				});

				if (!response.ok) throw new Error(String(response.status));

				const result = (await response.json()) as { id: string };

				lastSavedRef.current = current;
				setDraftId(result.id);
				draftIdRef.current = result.id;
				setSaveState("saved");
			} catch {
				setSaveState("error");
			} finally {
				savingRef.current = false;

				// typing went on while this save was running: save that too
				if (JSON.stringify(snapshotRef.current()) !== lastSavedRef.current) {
					window.setTimeout(() => void saveNowRef.current(), 300);
				}
			}
		},
		[snapshot],
	);

	saveNowRef.current = saveNow;

	const saveLocal = useCallback(() => {
		try {
			const current = JSON.stringify(snapshot());

			if (current === initialRef.current) {
				localStorage.removeItem(localKey(post?.id));
			} else {
				localStorage.setItem(
					localKey(post?.id),
					JSON.stringify({ ...snapshot(), at: new Date().toISOString() }),
				);
			}
		} catch {}
	}, [snapshot, post?.id]);

	// offer back edits of a published post that were never saved
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs once on mount
	useEffect(() => {
		if (!post?.published) return;

		try {
			const raw = localStorage.getItem(localKey(post.id));
			const stored = raw ? (JSON.parse(raw) as LocalCopy) : null;

			if (stored) {
				const { at: _at, ...rest } = stored;

				if (JSON.stringify(rest) !== initialRef.current) setRecovered(stored);
			}
		} catch {}
	}, []);

	useEffect(() => {
		const timer = window.setTimeout(() => {
			if (canAutosaveToServer) {
				void saveNow();
			} else {
				saveLocal();
			}
		}, 500);

		return () => window.clearTimeout(timer);
	}, [canAutosaveToServer, saveNow, saveLocal]);

	const flushRef = useRef(() => {});

	flushRef.current = () => {
		if (submittingRef.current) return;

		if (canAutosaveToServer) {
			void saveNow(true);
		} else {
			saveLocal();
		}
	};

	useEffect(() => {
		const flush = () => flushRef.current();
		const onHide = () => {
			if (document.visibilityState === "hidden") flush();
		};

		document.addEventListener("visibilitychange", onHide);
		window.addEventListener("pagehide", flush);

		return () => {
			document.removeEventListener("visibilitychange", onHide);
			window.removeEventListener("pagehide", flush);
			// leaving through an in-app link, where the page is never unloaded
			flush();
		};
	}, []);

	const hasTitle = title.trim().length > 0;
	const hasDescription = description.trim().length > 0;
	const hasContent = content.trim().length > 0;
	const hasTags = selectedTagIds.length > 0;
	const hasImage = imageUrl.trim().length > 0;
	const hasSlug = slug.trim().length > 0;

	const previewTags = availableTags
		.filter((tag) => selectedTagIds.includes(tag.id))
		.map((tag) => tag.name)
		.sort((a, b) => a.localeCompare(b, "el"));

	const showTitleWarning = publishAttempted && !hasTitle;
	const showDescriptionWarning = publishAttempted && !hasDescription;
	const showContentWarning = publishAttempted && !hasContent;
	const showTagWarning = publishAttempted && !hasTags;
	const showImageWarning = publishAttempted && !hasImage;
	const showSlugWarning = publishAttempted && !hasSlug;

	const draftText =
		saveState === "saving"
			? "Αποθήκευση πρόχειρου…"
			: saveState === "saved"
				? "Το πρόχειρο αποθηκεύτηκε αυτόματα."
				: saveState === "error"
					? "Αποτυχία αυτόματης αποθήκευσης."
					: "Αυτόματη αποθήκευση πρόχειρου ενεργή.";

	const statusText = justSaved
		? "Αποθηκεύτηκε ✓"
		: canAutosaveToServer
			? draftText
			: "Δημοσιευμένο: οι αλλαγές κρατούνται τοπικά μέχρι να πατήσεις 'Αποθήκευση'.";

	// called from onSubmit, not as the form's action: after an action React puts the fields
	// back to their old values, also when the save failed
	const save = (formData: FormData) => {
		const snapshotAtSubmit = snapshotRef.current();

		setSaveError("");

		startSubmit(async () => {
			let outcome: SaveOutcome;
			const { alts, coverAlt } = await fillAlts(formData);
			const sentSnapshot = JSON.stringify({
				...snapshotAtSubmit,
				content: applyAlts(snapshotAtSubmit.content, alts),
				image_alt: coverAlt || snapshotAtSubmit.image_alt,
			});

			// shown in the editor too, also if the save fails, so nothing is paid for twice
			setContent((current) => applyAlts(current, alts));
			if (coverAlt) setImageAlt(coverAlt);

			try {
				outcome = await action(formData);
			} catch (error) {
				// a redirect after the first save of a new article is not a failure
				unstable_rethrow(error);
				outcome = {
					error: "Η αποθήκευση απέτυχε. Έλεγξε τη σύνδεσή σου και δοκίμασε ξανά.",
				};
			}

			submittingRef.current = false;

			if (outcome?.error) {
				if (outcome.id) {
					setDraftId(outcome.id);
					draftIdRef.current = outcome.id;
				}

				setSaveError(outcome.error);
				return;
			}

			setPushNote(outcome?.push ?? "");
			if (outcome?.version) setBaseVersion(outcome.version);

			// Saving keeps the editor open, so what was sent is now the saved version.
			initialRef.current = sentSnapshot;
			lastSavedRef.current = sentSnapshot;

			try {
				localStorage.removeItem(localKey(post?.id));
				if (draftIdRef.current) localStorage.removeItem(localKey(draftIdRef.current));
			} catch {}

			setRecovered(null);
			setJustSaved(true);
			window.setTimeout(() => setJustSaved(false), 4000);
		});
	};

	return (
		<form
			id="post-form"
			className="form-card form-grid"
			onSubmit={(event) => {
				const form = event.currentTarget;
				const submitter = (event.nativeEvent as SubmitEvent).submitter;

				// deleting must not be blocked by the publish checks
				if (submitter?.hasAttribute("formaction")) {
					return;
				}

				event.preventDefault();

				if (submitting) return;

				// a background save still running could create a second copy of a new post
				if (savingRef.current) {
					window.setTimeout(() => form.requestSubmit(submitter as HTMLElement | null), 300);

					return;
				}

				const publishedInput = form.elements.namedItem("published");

				const willPublish = publishedInput instanceof HTMLInputElement && publishedInput.checked;

				if (willPublish) {
					setPublishAttempted(true);

					if (!hasTitle || !hasDescription || !hasContent || !hasSlug || !hasTags || !hasImage) {
						return;
					}
				}

				// kept in this browser until the server says the save worked
				if (!canAutosaveToServer) saveLocal();

				submittingRef.current = true;
				save(new FormData(form));
			}}
		>
			{draftId && <input type="hidden" name="id" value={draftId} />}
			{post?.published && <input type="hidden" name="base_version" value={baseVersion} />}

			{recovered && (
				<div className="draft-recovery" role="status">
					<span>
						Βρέθηκαν μη αποθηκευμένες αλλαγές από{" "}
						{new Date(recovered.at).toLocaleString("el-GR", { timeZone: "Europe/Athens" })}.
					</span>

					<button
						type="button"
						className="button"
						onClick={() => {
							setTitle(recovered.title);
							setSlug(recovered.slug);
							setDescription(recovered.description);
							setContent(recovered.content);
							setImageUrl(recovered.image_url);
							setImageAlt(recovered.image_alt);
							setImageCaption(recovered.image_caption);
							setSelectedTagIds(recovered.tag_ids);
							setRecovered(null);
						}}
					>
						Επαναφορά
					</button>

					<button
						type="button"
						className="button secondary"
						onClick={() => {
							try {
								localStorage.removeItem(localKey(post?.id));
							} catch {}

							setRecovered(null);
						}}
					>
						Απόρριψη
					</button>
				</div>
			)}

			<div className="form-row">
				<div className="form-field">
					<label htmlFor="title">Τίτλος</label>

					<input
						id="title"
						name="title"
						maxLength={180}
						value={title}
						onChange={(e) => setTitle(e.target.value)}
					/>

					<p
						className={`form-warning-slot ${showTitleWarning || titleTooLong ? "visible" : ""} ${
							showTitleWarning ? "" : severityClass(titleLines)
						}`}
						role="alert"
					>
						{showTitleWarning
							? "⚠ Για δημοσίευση πρέπει να υπάρχει τίτλος άρθρου."
							: `⚠ ${tooLongMessage("Ο τίτλος", titleLines, "θα φαίνεται κομμένος ή πολύ μεγάλος")}`}
					</p>
				</div>

				<div className="form-field">
					<label htmlFor="slug">Slug</label>

					<div className="slug-field">
						<input
							id="slug"
							name="slug"
							maxLength={120}
							value={slug}
							onChange={(e) => setSlug(e.target.value)}
						/>

						<button
							type="button"
							className="button secondary slug-generate"
							disabled={!hasTitle}
							title={hasTitle ? "Δημιουργία slug από τον τίτλο" : "Γράψε πρώτα τίτλο"}
							onClick={() => setSlug(greeklishSlug(title, 120))}
						>
							Δημιουργία slug
						</button>
					</div>

					<p
						className={`form-warning-slot ${showSlugWarning || slugIsInvalid ? "visible" : ""}`}
						role="alert"
					>
						{showSlugWarning
							? "⚠ Για δημοσίευση πρέπει να υπάρχει slug άρθρου."
							: "⚠ Το slug πρέπει να περιέχει μόνο πεζά αγγλικά γράμματα, " +
								"αριθμούς και παύλες."}
					</p>
				</div>
			</div>

			<div className="form-field">
				<label htmlFor="description">Περιγραφή</label>

				<textarea
					id="description"
					name="description"
					maxLength={400}
					style={{ minHeight: 100 }}
					value={description}
					onChange={(e) => setDescription(e.target.value)}
				/>

				<p
					className={`form-warning-slot ${
						showDescriptionWarning || descriptionTooLong ? "visible" : ""
					} ${showDescriptionWarning ? "" : severityClass(descriptionLines)}`}
					role="alert"
				>
					{showDescriptionWarning
						? "⚠ Για δημοσίευση πρέπει να υπάρχει περιγραφή άρθρου."
						: `⚠ ${tooLongMessage("Η περιγραφή", descriptionLines, "θα εμφανιστεί κομμένη με «...»")}`}
				</p>
			</div>

			<div className="form-field">
				<label htmlFor="content">Άρθρο (Markdown)</label>

				<textarea
					id="content"
					name="content"
					value={content}
					onChange={(e) => setContent(e.target.value)}
					style={{
						minHeight: 420,
						fontFamily: "ui-monospace,SFMono-Regular,Consolas,monospace",
					}}
				/>

				<p className={`form-warning-slot ${showContentWarning ? "visible" : ""}`} role="alert">
					⚠ Για δημοσίευση πρέπει να υπάρχει περιεχόμενο άρθρου.
				</p>
			</div>

			<div className="form-row image-fields">
				<div className="form-field">
					<label htmlFor="image_url">Image URL</label>

					<input
						id="image_url"
						name="image_url"
						value={imageUrl}
						onChange={(e) => setImageUrl(e.target.value)}
					/>
				</div>

				<div className="form-field">
					<label htmlFor="image_alt">Image Alt</label>

					<input
						id="image_alt"
						name="image_alt"
						maxLength={180}
						value={imageAlt}
						onChange={(e) => setImageAlt(e.target.value)}
					/>
				</div>
			</div>

			<div className="form-field">
				<label htmlFor="image_caption">Λεζάντα κύριας εικόνας (προαιρετικό)</label>

				<input
					id="image_caption"
					name="image_caption"
					maxLength={300}
					placeholder="π.χ. Δορυφορική εικόνα, 24/10 06:00 · Πηγή: ΕΜΥ"
					value={imageCaption}
					onChange={(e) => setImageCaption(e.target.value)}
				/>

				<small>
					Για εικόνες μέσα στο κείμενο βάλε τη λεζάντα σε εισαγωγικά μετά το link:{" "}
					<code>![alt](https://… "Λεζάντα")</code>
				</small>
			</div>

			<p className={`form-warning-slot ${showImageWarning ? "visible" : ""}`} role="alert">
				⚠ Για δημοσίευση πρέπει να υπάρχει εικόνα άρθρου.
			</p>

			<ImagePicker
				currentUrl={imageUrl}
				onSelect={(url) => {
					setImageUrl(url);

					// the alt text becomes the picture's own name (not its address); a name filled
					// in by an earlier pick is replaced, one you typed yourself is kept
					const name = imageNameFromUrl(url);

					if (name && (!imageAlt || imageAlt === autoAltRef.current)) {
						setImageAlt(name);
						autoAltRef.current = name;
					}

					// then a real description, unless you typed your own meanwhile
					if (!imageAlt || imageAlt === autoAltRef.current || imageAlt === name) {
						void fetchAlt(url).then((alt) => {
							if (!alt) return;

							setImageAlt((current) => {
								if (current && current !== autoAltRef.current) return current;

								autoAltRef.current = alt;

								return alt;
							});
						});
					}
				}}
			/>

			<div className="form-field">
				<div className="form-label">Ετικέτες</div>

				<TagPicker
					tags={availableTags}
					selectedIds={selectedTagIds}
					onChange={setSelectedTagIds}
				/>

				<p className={`form-warning-slot ${showTagWarning ? "visible" : ""}`} role="alert">
					⚠ Για δημοσίευση πρέπει να επιλέξεις τουλάχιστον μία ετικέτα.
				</p>
			</div>

			<div className="form-row">
				<div className="form-field">
					<label htmlFor="published_at">Ημερομηνία/ώρα δημοσίευσης</label>

					<input
						id="published_at"
						name="published_at"
						type="datetime-local"
						value={publishedAt}
						onChange={(event) => setPublishedAt(event.target.value)}
					/>
				</div>

				<div className="form-field" style={{ alignSelf: "end" }}>
					<PushNote sent={post?.push_sent} />

					<label className="publish-option">
						<input
							type="checkbox"
							name="published"
							checked={published}
							onChange={(e) => {
								setPublished(e.target.checked);

								if (!e.target.checked) {
									setPublishAttempted(false);
								}
							}}
						/>
						<span>Δημοσιευμένο</span>
					</label>

					<PushOption
						className="publish-option"
						enabled={post?.push_enabled}
						checked={pushEnabled}
						onChange={setPushEnabled}
						sent={post?.push_sent}
					/>
				</div>
			</div>

			<div className="form-field">
				<div className="post-preview-head">
					<div className="form-label">Προεπισκόπηση</div>

					<button
						type="button"
						className="button secondary"
						aria-expanded={showPreview}
						onClick={() => setShowPreview((value) => !value)}
					>
						{showPreview ? "Απόκρυψη" : "Εμφάνιση προεπισκόπησης"}
					</button>
				</div>

				{showPreview && (
					<PostPreview
						title={title}
						description={description}
						content={content}
						imageUrl={imageUrl}
						imageAlt={imageAlt}
						imageCaption={imageCaption}
						tags={previewTags}
					/>
				)}
			</div>

			<div className="form-actions">
				<button className="button" type="submit" disabled={submitting}>
					{submitting ? "Αποθήκευση…" : "Αποθήκευση"}
				</button>

				<span className={`autosave-status ${justSaved ? "saved" : saveState}`} aria-live="polite">
					{statusText}
					{justSaved && pushNote ? ` ${pushNote}` : ""}
				</span>

				{saveError && (
					<span className="autosave-status error" role="alert">
						{saveError}
					</span>
				)}

				{draftId && (
					<DeleteConfirmButton
						id={draftId}
						name={title || post?.title || "Χωρίς τίτλο"}
						action={deletePostAction}
						itemType="άρθρου"
						grammar="το άρθρο"
						parentFormId="post-form"
					/>
				)}

				<PostsListLink className="button secondary">Ακύρωση</PostsListLink>
			</div>

			{/* Hidden copies of a card's text at two real widths: a small phone (360px screen) and the
			    3-column desktop grid. Padding and borders are already taken off the widths, and each
			    copy uses the text sizes of its own device, not those of this window. */}
			<div
				ref={measureGridRef}
				aria-hidden="true"
				style={{
					position: "absolute",
					left: "-100000px",
					top: 0,
					visibility: "hidden",
					pointerEvents: "none",
				}}
			>
				<div className="post-grid" style={{ display: "block" }}>
					{[
						{
							device: "phone",
							width: 282,
							titleRef: phoneTitleRef,
							descriptionRef: phoneDescriptionRef,
						},
						{
							device: "desktop",
							width: 334,
							titleRef: desktopTitleRef,
							descriptionRef: desktopDescriptionRef,
						},
					].map(({ device, width, titleRef, descriptionRef }) => (
						<article
							key={width}
							className={`post-card post-card-${device}`}
							style={{ width, padding: 0, border: 0, height: "auto" }}
						>
							<div className="post-card-body" style={{ padding: 0 }}>
								<h3 ref={titleRef}>{title || "\u00a0"}</h3>

								{/* The card clips this paragraph at 3 lines; measure it unclipped. */}
								<p ref={descriptionRef} className="post-measure">
									{description || "\u00a0"}
								</p>
							</div>
						</article>
					))}
				</div>
			</div>
		</form>
	);
}
