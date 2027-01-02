import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans, Noto_Serif } from "next/font/google";
import "./globals.css";
import { Analytics } from "@vercel/analytics/next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { AdminLink } from "@/components/AdminLink";
import { CookieConsent, CookieSettingsButton } from "@/components/CookieConsent";
import { InstallApp } from "@/components/InstallApp";
import { LoadProgress } from "@/components/LoadProgress";
import { MobileTabBar } from "@/components/MobileTabBar";
import { NotificationGuide } from "@/components/NotificationGuide";
import { PushToggle } from "@/components/PushToggle";
import { PwaRegister } from "@/components/PwaRegister";
import { RefreshOnNavigate } from "@/components/RefreshOnNavigate";
import { SiteTour, TourButton } from "@/components/SiteTour";
import { ThemeSync } from "@/components/ThemeSync";
import { ThemeToggle } from "@/components/ThemeToggle";
import { WeatherBanner } from "@/components/WeatherBanner";

const notoSerif = Noto_Serif({
	subsets: ["greek", "latin"],
	variable: "--font-noto-serif",
	display: "swap",
});

const plexSans = IBM_Plex_Sans({
	subsets: ["greek", "latin"],
	weight: ["400", "500", "600", "700"],
	variable: "--font-plex-sans",
	display: "swap",
});

export const metadata: Metadata = {
	title: "GreeceWeather",
	description: "Μετεωρολογικές αναλύσεις, προγνώσεις και άρθρα για τον καιρό στην Ελλάδα.",
	icons: { apple: "/icons/apple-touch-icon.png" },
	appleWebApp: { capable: true, title: "GreeceWeather", statusBarStyle: "default" },
	metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"),
	alternates: {
		types: {
			"application/rss+xml": [
				{ url: "/feed.xml", title: "GreeceWeather · Άρθρα" },
				{ url: "/outlooks/feed.xml", title: "GreeceWeather · Χάρτες" },
			],
		},
	},
	openGraph: {
		title: "GreeceWeather",
		description: "Μετεωρολογικές αναλύσεις, προγνώσεις και άρθρα για τον καιρό στην Ελλάδα.",
		url: "/",
		siteName: "GreeceWeather",
		locale: "el_GR",
		type: "website",
		images: [
			{
				url: "/images/supercell.jpg",
				width: 1200,
				height: 630,
				alt: "GreeceWeather",
			},
		],
	},
};

export const viewport: Viewport = {
	colorScheme: "light dark",
	themeColor: "#0e2233",
	viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
	return (
		<html
			lang="el"
			data-scroll-behavior="smooth"
			className={`${notoSerif.variable} ${plexSans.variable}`}
			suppressHydrationWarning
		>
			<head>{typeof window === "undefined" ? <script src="/theme-init.js" /> : null}</head>
			<body>
				<ThemeSync />
				<PwaRegister />
				<RefreshOnNavigate />
				<Suspense>
					<LoadProgress />
				</Suspense>
				<Link className="skip-link" href="#content">
					Μετάβαση στο περιεχόμενο
				</Link>
				<header className="site-header">
					<div className="container header-inner">
						<Link className="brand" href="/" aria-label="Αρχική σελίδα GreeceWeather">
							<Image src="/icon.svg" loading="eager" alt="" width={32} height={32} />
							<span>
								GreeceWeather<span className="brand-tld">.gr</span>
							</span>
						</Link>
						<div className="header-right">
							<nav className="site-nav" aria-label="Κύρια πλοήγηση">
								<Link href="/">Αρχική</Link>
								<Link href="/posts">Άρθρα</Link>
								<Link href="/outlooks">Χάρτες</Link>
								<Link href="/tools">Εργαλεία</Link>
							</nav>
							<AdminLink />
							<PushToggle variant="bell" />
							<ThemeToggle />
						</div>
					</div>
				</header>

				<WeatherBanner />

				<main id="content">{children}</main>
				<MobileTabBar />
				<footer className="site-footer">
					<div className="container footer-inner">
						<div>
							<strong>GreeceWeather</strong>
							<span> · {new Date().getFullYear()}</span>
						</div>
						<div>Μετεωρολογία και καιρός στην Ελλάδα</div>
						<InstallApp />
						<PushToggle />
						<TourButton />
						<CookieSettingsButton />
						<Link href="/privacy">Απόρρητο</Link>
						<Link href="/terms">Όροι χρήσης</Link>
					</div>
				</footer>
				<NotificationGuide />
				<SiteTour />
				<CookieConsent />
				<Analytics />
			</body>
		</html>
	);
}
