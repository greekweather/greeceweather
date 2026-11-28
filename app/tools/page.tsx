import type { Metadata } from "next";
import Link from "next/link";
import { SnowIcon } from "@/components/tools/ToolIcons";

export const metadata: Metadata = {
	title: "Εργαλεία · GreeceWeather",
	description:
		"Εργαλεία για να διαβάζεις καλύτερα την πρόγνωση, όπως ο υπολογισμός του ύψους χιονόπτωσης.",
	alternates: { canonical: "/tools" },
};

const TOOLS = [
	{
		href: "/tools/snow-level",
		title: "Ύψος χιονόπτωσης",
		text: "Βάλε τιμές από το μοντέλο και δες από ποιο υψόμετρο και πάνω χιονίζει, με εύρος και βαθμό αξιοπιστίας.",
		uses: [
			"Θερμοκρασίες 2 m–500 hPa",
			"Υγρασία",
			"Γεωδυναμικό ύψος",
			"Άνεμος",
			"Υετός",
			"Ώρα και εποχή",
		],
		icon: <SnowIcon size={34} />,
	},
];

export default function ToolsPage() {
	return (
		<>
			<section className="page-header">
				<div className="container">
					<p className="eyebrow">ΕΡΓΑΛΕΙΑ</p>
					<h1>Εργαλεία</h1>
					<p>Μικρά εργαλεία για να διαβάζεις καλύτερα τις προγνώσεις.</p>
				</div>
			</section>

			<section className="section">
				<div className="container">
					<div className="tool-cards">
						{TOOLS.map((tool) => (
							<Link className="tool-card" href={tool.href} key={tool.href}>
								<span className="tool-card-icon">{tool.icon}</span>
								<h2>{tool.title}</h2>
								<p>{tool.text}</p>

								<ul className="tool-chips" aria-label="Τι μπορείς να δώσεις">
									{tool.uses.map((use) => (
										<li key={use}>{use}</li>
									))}
								</ul>

								<span className="button">Άνοιγμα εργαλείου</span>
							</Link>
						))}
					</div>
				</div>
			</section>
		</>
	);
}
