import Image from "next/image";
import Link from "next/link";
import { EmptyState } from "@/components/EmptyState";
import { JsonLd } from "@/components/JsonLd";
import { formatDate, PostCard } from "@/components/PostCard";
import { getPublishedPosts } from "@/lib/posts";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";

export const revalidate = 60;

export default async function HomePage() {
	const posts = await getPublishedPosts(9);
	const [featured, ...remainingPosts] = posts;
	const secondaryPosts = remainingPosts.slice(0, 2);
	const regularPosts = remainingPosts.slice(2);

	return (
		<>
			<JsonLd
				data={{
					"@context": "https://schema.org",
					"@graph": [
						{
							"@type": "WebSite",
							"@id": `${SITE_URL}/#website`,
							url: SITE_URL,
							name: SITE_NAME,
							description: SITE_DESCRIPTION,
							inLanguage: "el-GR",
							publisher: { "@id": `${SITE_URL}/#organization` },
						},
						{
							"@type": "Organization",
							"@id": `${SITE_URL}/#organization`,
							name: SITE_NAME,
							url: SITE_URL,
							logo: `${SITE_URL}/icons/icon-512.png`,
						},
					],
				}}
			/>

			<section
				className="hero"
				style={{
					["--hero-background" as string]: "url(/images/lightningbackground.jpg)",
				}}
			>
				<div className="container hero-inner">
					<p className="eyebrow">ΜΕΤΕΩΡΟΛΟΓΙΑ · ΕΛΛΑΔΑ</p>
					<h1>
						Ο καιρός, χωρίς υπερβολές και{" "}
						<a
							href="https://www.lexilogia.gr/threads/%CE%B5%CE%BD%CF%84%CF%85%CF%80%CF%89%CF%83%CE%B9%CE%BF%CE%B8%CE%B7%CF%81%CE%AF%CE%B1-%CE%BA%CE%B1%CE%B9-%CE%B5%CE%BD%CF%84%CF%85%CF%80%CF%89%CF%83%CE%B9%CE%BF%CE%B8%CE%B7%CF%81%CE%B9%CE%BA%CF%8C%CF%82.17172/"
							target="_blank"
							rel="noopener noreferrer"
							title="Τι σημαίνει εντυπωσιοθηρία"
							style={{
								color: "inherit",
								textDecoration: "underline dotted",
								textUnderlineOffset: "0.18em",
							}}
						>
							εντυπωσιοθηρία
						</a>
						.
					</h1>
					<p className="hero-copy">
						Προγνώσεις, αναλύσεις και μετεωρολογικά άρθρα που βασίζονται στα διαθέσιμα επιστημονικά
						δεδομένα. Με ψυχραιμία, σαφήνεια και χωρίς κινδυνολογία.
					</p>
				</div>
			</section>

			<section className="section">
				<div className="container">
					<div className="section-heading">
						<h2>Τελευταία άρθρα</h2>
						<Link className="text-link" href="/posts">
							Όλα τα άρθρα
						</Link>
					</div>

					{featured ? (
						<>
							<Link className="featured-main" href={`/posts/${featured.slug}`}>
								{featured.image_url && (
									<Image
										src={featured.image_url}
										alt={featured.image_alt || featured.title}
										width={1200}
										height={675}
									/>
								)}
								<div className="featured-main-content">
									<p className="post-meta">{formatDate(featured.published_at)}</p>

									{featured.tags?.length > 0 && (
										<div className="post-tags">
											{featured.tags.map((tag) => (
												<span key={tag}>{tag}</span>
											))}
										</div>
									)}

									<h2>{featured.title}</h2>

									{featured.description && (
										<p className="featured-main-description">{featured.description}</p>
									)}
									<span className="featured-read-more">Διαβάστε το άρθρο →</span>
								</div>
							</Link>

							{secondaryPosts.length > 0 && (
								<div className="featured-secondary-grid">
									{secondaryPosts.map((post) => (
										<Link
											key={post.id}
											className="featured-secondary"
											href={`/posts/${post.slug}`}
										>
											{post.image_url && (
												<Image
													src={post.image_url}
													alt={post.image_alt || post.title}
													width={1200}
													height={675}
												/>
											)}

											<div className="featured-secondary-content">
												<p className="post-meta">{formatDate(post.published_at)}</p>

												{post.tags?.length > 0 && (
													<div className="post-tags">
														{post.tags.map((tag) => (
															<span key={tag}>{tag}</span>
														))}
													</div>
												)}

												<h3>{post.title}</h3>

												{post.description && (
													<p className="featured-secondary-description">{post.description}</p>
												)}
												<span className="featured-read-more">Διαβάστε το άρθρο →</span>
											</div>
										</Link>
									))}
								</div>
							)}

							{regularPosts.length > 0 && (
								<div className="post-grid homepage-post-grid">
									{regularPosts.map((post) => (
										<PostCard key={post.id} post={post} />
									))}
								</div>
							)}
						</>
					) : (
						<EmptyState>Δεν υπάρχουν ακόμη άρθρα</EmptyState>
					)}
				</div>
			</section>
		</>
	);
}
