import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
	title: "Εργαλεία · GreeceWeather",
	description: "Εργαλεία για να διαβάζεις καλύτερα την πρόγνωση, όπως ο υπολογισμός του ύψους χιονόπτωσης.",
	alternates: { canonical: "/tools" },
};

const TOOLS = [
	{
		href: "/tools/snow-level",
		title: "Ύψος χιονόπτωσης",
		text: "Βάλε τιμές από το μοντέλο (θερμοκρασίες, υγρασία, άνεμο, υετό…) και δες από ποιο υψόμετρο και πάνω χιονίζει.",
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
								<h2>{tool.title}</h2>
								<p>{tool.text}</p>
								<span className="text-link">
									Άνοιγμα <span aria-hidden="true">→</span>
								</span>
							</Link>
						))}
					</div>
				</div>
			</section>
		</>
	);
}
