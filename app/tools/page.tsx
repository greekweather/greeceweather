import type { Metadata } from "next";
import Link from "next/link";
import { ToolDisclaimer } from "@/components/tools/ToolDisclaimer";
import { MapIcon, SnowIcon } from "@/components/tools/ToolIcons";

export const metadata: Metadata = {
	title: "Εργαλεία · GreeceWeather",
	description: "Εργαλεία για καλύτερη κατανόηση των προγνώσεων.",
	alternates: { canonical: "/tools" },
};

const TOOLS = [
	{
		href: "/tools/precip-type",
		title: "Είδος και ένταση υετού στην Ευρώπη (3D)",
		text: "Βροχή, χιονόνερο, χιόνι, παγωμένη βροχή ή καταιγίδα, και πόσο δυνατά, ώρα με την ώρα.",
		uses: ["Είδος υετού", "Ένταση", "Πρόγνωση 48 ωρών"],
		icon: <MapIcon size={34} />,
	},
	{
		href: "/tools/map",
		title: "Ευρώπη: Χάρτης καιρού (3D)",
		text: "Σύνθετος χάρτης, όπου φαίνεται σε τρισδιάστατη μορφή η θερμοκρασία, ο άνεμος και η ατμοσφαιρική πίεση σε διάφορα στρώματα της ατμόσφαιρας για τις επόμενες 48 ώρες.",
		uses: ["Θερμοκρασία", "Άνεμος", "Ατμοσφαιρική Πίεση", "Τρισδιάστατος χάρτης"],
		icon: <MapIcon size={34} />,
	},
	{
		href: "/tools/waves",
		title: "Ευρώπη: Κύματα (3D)",
		text: "Το προβλεπόμενο ύψος και η κατεύθυνση των κυμάτων στα νερά της Ευρώπης, παράλληλα με τον άνεμο στα 10 μ. για τις επόμενες 48 ώρες.",
		uses: ["Κυματισμός", "Άνεμος", "Τρισδιάστατος χάρτης"],
		icon: <MapIcon size={34} />,
	},
	{
		href: "/tools/gusts",
		title: "Ευρώπη: Ριπές ανέμου (3D)",
		text: "Οι μέγιστες προβλεπόμενες ριπές ανέμου στην Ευρώπη στα 10 μ., μαζί με την ατμοσφαιρική πίεση για τις επόμενες 48 ώρες.",
		uses: ["Ριπές ανέμου", "Τρισδιάστατος χάρτης"],
		icon: <MapIcon size={34} />,
	},
	{
		href: "/tools/dust",
		title: "Ευρώπη: Σκόνη και ποιότητα αέρα (3D)",
		text: "Η προβλεπόμενη αφρικανική σκόνη και ο αριθμός σωματιδίων του αέρα στην Ευρώπη, με δεδομένα από το CAMS, για τις επόμενες 48 ώρες.",
		uses: ["Αφρικανική σκόνη", "PM10", "PM2.5", "Τρισδιάστατος χάρτης"],
		icon: <MapIcon size={34} />,
	},
	{
		href: "/tools/precipitation",
		title: "Ευρώπη: Βροχή και χιόνι στην Ευρώπη (3D)",
		text: "Το προβλεπόμενο είδος υετού και η έντασή του ανά 3 ή 6 ώρες, μαζί με την ατμοσφαιρική πίεση και τους ανέμους στα 10 μ., για τις επόμενες 48 ώρες.",
		uses: ["Πρόγνωση υετού", "Άνεμος", "Τρισδιάστατος χάρτης"],
		icon: <MapIcon size={34} />,
	},
	{
		href: "/tools/freezing-level",
		title: "Ευρώπη: Ισόθερμη 0 °C (3D)",
		text: "Το ύψος που αναμένεται να βρίσκεται το παγωτικό επίπεδο στην Ευρώπη για τις επόμενες 48 ώρες.",
		uses: ["Παγωτικό επίπεδο", "Τρισδιάστατος χάρτης"],
		icon: <MapIcon size={34} />,
	},
	{
		href: "/tools/storm",
		title: "Υπολογισμός της δυναμικής μιας καταιγίδας",
		text: "Αλγόριθμος υπολογισμού της ατμοσφαιρικής αστάθειας και των φαινομένων που μπορεί να συνοδεύουν μια καταιγίδα, μέσω πολλαπλών παραμέτρων.",
		uses: ["Ατμοσφαιρική αστάθεια", "Καταιγίδες", "Χαλάζι", "Ριπές ανέμων"],
		icon: <MapIcon size={34} />,
	},
	{
		href: "/tools/snow-level",
		title: "Υπολογισμός του ύψους χιονόπτωσης",
		text: "Αλγόριθμος υπολογισμού του ύψους όπου η βροχή μετατρέπεται σε χιόνι, μέσω πολλαπλών παραμέτρων.",
		uses: ["Χιονόπτωση", "Μετατροπή βροχής σε χιόνι"],
		icon: <SnowIcon size={34} />,
	},
	{
		href: "/tools/snow-map",
		title: "Ελλάδα: Είδος υετού",
		text: "Πού θα πέφτει χιόνι, χιονόνερο ή βροχή τις επόμενες 48 ώρες, με πιθανότητες, χιονοστρώση και το όριο του χιονιού πάνω στα βουνά σε 3D.",
		uses: [
			"Πιθανότητες ανά είδος",
			"Χιονοστρώση",
			"Ανάγλυφο 3D",
			"Πάτα για το σημείο",
			"Πρόγνωση 48 ωρών",
		],
		icon: <SnowIcon size={34} />,
	},
];

const GROUPS = [
	{ id: "maps", title: "Καιρός", tools: ["map"] },
	{ id: "wind", title: "Άνεμος και θάλασσα", tools: ["gusts", "waves"] },
	{ id: "snow", title: "Χιόνι και ψύχος", tools: ["snow-level", "snow-map", "freezing-level"] },
	{ id: "precip", title: "Υετός", tools: ["precip-type", "precipitation"] },
	{ id: "storm", title: "Καταιγίδες", tools: ["storm"] },
	{ id: "air", title: "Ποιότητα αέρα", tools: ["dust"] },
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
					<ToolDisclaimer kind="general" />

					<nav className="tool-jump" aria-label="Κατηγορίες εργαλείων">
						{GROUPS.map((group) => (
							<a className="button secondary" href={`#${group.id}`} key={group.id}>
								{group.title}
							</a>
						))}
					</nav>

					{GROUPS.map((group) => (
						<section className="tool-category" id={group.id} key={group.id}>
							<h2>{group.title}</h2>
							<div className="tool-cards">
								{group.tools
									.flatMap((name) => TOOLS.filter((tool) => tool.href === `/tools/${name}`))
									.map((tool) => (
										<Link className="tool-card" href={tool.href} key={tool.href}>
											<span className="tool-card-icon">{tool.icon}</span>
											<h3>{tool.title}</h3>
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
						</section>
					))}
				</div>
			</section>
		</>
	);
}
