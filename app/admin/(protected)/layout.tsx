import Link from "next/link";
import { signOutAction } from "@/app/actions";
import { AdminTabBar } from "@/components/admin/AdminTabBar";
import { PostsListLink } from "@/components/admin/PostsListLink";
import { requireAdmin } from "@/lib/auth";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
	const user = await requireAdmin();

	return (
		<div className="admin-shell">
			<aside className="admin-sidebar">
				<div className="admin-brand">
					<p className="eyebrow">ADMIN</p>
					<strong>GreeceWeather</strong>
				</div>

				<nav className="admin-sidebar-nav" aria-label="Admin navigation">
					<Link href="/admin">Πίνακας Ελέγχου</Link>

					<div className="admin-nav-group">
						<span>Περιεχόμενο</span>

						<PostsListLink>Άρθρα</PostsListLink>
						<Link href="/admin/tags">Ετικέτες</Link>
						<Link href="/admin/media">Πολυμέσα</Link>
						<Link href="/admin/banner">Μπάνερ</Link>
						<Link href="/admin/outlooks">Χάρτες</Link>
					</div>

					<div className="admin-nav-group">
						<span>Σύστημα</span>

						<Link href="/admin/backup">Αντίγραφα ασφαλείας</Link>
						<Link href="/admin/devices">Συσκευές</Link>
					</div>
				</nav>

				<div className="admin-sidebar-footer">
					<span>{user.email}</span>

					<Link href="/">← Δημόσια σελίδα</Link>

					<form action={signOutAction}>
						<button type="submit">Αποσύνδεση</button>
					</form>
				</div>
			</aside>

			<main className="admin-main">{children}</main>

			<AdminTabBar>
				<span className="admin-more-user">{user.email}</span>
				<Link href="/admin/tags">Ετικέτες</Link>
				<Link href="/admin/media">Πολυμέσα</Link>
				<Link href="/admin/backup">Αντίγραφα ασφαλείας</Link>
				<Link href="/admin/devices">Συσκευές</Link>
				<Link href="/">← Δημόσια σελίδα</Link>
				<form action={signOutAction}>
					<button type="submit">Αποσύνδεση</button>
				</form>
			</AdminTabBar>
		</div>
	);
}
