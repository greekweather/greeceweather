import { FONT } from "@/components/outlook/parts";
import { LAND_PATH } from "@/lib/outlook/basemap";
import { toUnits } from "@/lib/outlook/geo";
import { type Area, type Kind, LEVELS } from "@/lib/severe";
import { CATEGORY_LINES, LEGEND, SEVERE_NOTE } from "@/lib/severe-text";

const LEGEND_W = 250;
const SWATCH = [
	"M12 16l12 -16M26 16l12 -16",
	"M11 0l12 16M17 0l12 16M23 0l12 16M27 0l12 16",
	"M14 0v16M20 0v16M26 0v16M32 0v16",
];

// each level looks different: sparse lines, then dense crossing lines, then a dark shade
const PATTERNS = [
	{ id: "severe-cig1", size: 14, turn: 45, shade: 0, edge: 1.8 },
	{ id: "severe-cig2", size: 6, turn: -45, shade: 0, edge: 3 },
	{ id: "severe-cig3", size: 6, turn: 0, shade: 0.45, edge: 4.5 },
];

// a numbered badge on every outline, so the level can be read without the pattern
function badges(path: string) {
	return [...path.matchAll(/M(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
}

function Badge({ n, x, y, scale }: { n: number; x: number; y: number; scale: number }) {
	return (
		<g transform={`translate(${x} ${y}) scale(${scale})`}>
			<circle r={8} fill="#fff" stroke="#000" strokeWidth={1.5} />
			<text y={4} textAnchor="middle" fontSize={11} fontWeight={700} fill="#000">
				{n}
			</text>
		</g>
	);
}

/** The map of one day and hazard, with its legend on the right. */
export function SevereMap({ area, kind, label }: { area?: Area; kind: Kind; label: string }) {
	const [left, top] = toUnits(-14, 71);
	const [right, bottom] = toUnits(43, 34);
	const width = right - left;
	const height = bottom - top;
	const scale = height / 560;
	const legend = LEGEND[kind];
	const levels = LEVELS[kind];
	let y = 54;

	const lines = (text: string[], x: number, from: number, size = 11) =>
		text.map((line, i) => (
			<text x={x} y={from + i * (size + 3)} fontSize={size} fill="#16324f" key={line}>
				{line}
			</text>
		));

	const about = lines(legend.about, 10, y, 10.5);
	y += legend.about.length * 14 + 4;
	const rows = levels.map((level, n) => {
		const text = kind === "cat" ? [level.label, ...CATEGORY_LINES[n]] : [level.label];
		const row = (
			<g key={level.min}>
				<rect
					x={10}
					y={y}
					width={30}
					height={16}
					fill={level.color}
					stroke={level.line}
					strokeWidth={1.5}
				/>
				{lines(text.slice(0, 1), 48, y + 12)}
				{lines(text.slice(1), 48, y + 25, 9.5)}
			</g>
		);
		y += 22 + (text.length - 1) * 13;
		return row;
	});

	return (
		<svg
			className="severe-map"
			viewBox={`${left} ${top} ${width + LEGEND_W * scale} ${height}`}
			role="img"
			aria-label={label}
			fontFamily={FONT}
		>
			<defs>
				<clipPath id="severe-clip">
					<rect x={left} y={top} width={width} height={height} />
				</clipPath>
				{PATTERNS.map(({ id, size, turn, shade }) => (
					<pattern
						id={id}
						key={id}
						width={size * scale}
						height={size * scale}
						patternUnits="userSpaceOnUse"
						patternTransform={`rotate(${turn})`}
					>
						<rect width={size * scale} height={size * scale} fill="#000" fillOpacity={shade} />
						<line x1="0" y1="0" x2="0" y2={size * scale} stroke="#000" strokeWidth={2.4 * scale} />
					</pattern>
				))}
			</defs>
			<g clipPath="url(#severe-clip)">
				<rect x={left} y={top} width={width} height={height} fill="#cfe3f1" />
				<path d={LAND_PATH} fill="#f4f1e8" />
				{levels.map((level, n) => (
					<path
						d={area?.paths[n] ?? ""}
						fill={level.color}
						fillOpacity={0.72}
						fillRule="evenodd"
						stroke={level.line}
						strokeWidth={1.6 * scale}
						key={level.min}
					/>
				))}
				<path d={LAND_PATH} fill="none" stroke="#374151" strokeWidth={0.6 * scale} />
				{PATTERNS.map(({ id, edge }, n) => {
					const d = (Array.isArray(area?.hatch) && area.hatch[n]) || "";
					return (
						<g key={id}>
							<path d={d} fill={`url(#${id})`} fillRule="evenodd" />
							{/* a white rim keeps the black outline readable on dark colours */}
							<path d={d} fill="none" stroke="#fff" strokeWidth={(edge + 2.5) * scale} />
							<path d={d} fill="none" stroke="#000" strokeWidth={edge * scale} />
							{badges(d).map(([x, y]) => (
								<Badge n={n + 1} x={x} y={y} scale={scale} key={`${x} ${y}`} />
							))}
						</g>
					);
				})}
			</g>
			<g transform={`translate(${right} ${top}) scale(${scale})`}>
				<rect width={LEGEND_W} height={560} fill="#fff" stroke="#16324f" />
				<text x={10} y={18} fontSize={11} fontWeight={700} fill="#a8261c">
					ΜΗ ΕΠΙΣΗΜΟΣ ΧΑΡΤΗΣ
				</text>
				<text x={10} y={36} fontSize={12} fontWeight={700} fill="#16324f">
					{legend.title}
				</text>
				{about}
				{rows}
				{legend.cig.map((text, n) => (
					<g transform={`translate(0 ${y + 4 + n * 21})`} key={text}>
						{/* the swatch repeats the pattern of the map at legend size */}
						<rect x={10} width={30} height={16} fill="#fff" />
						<rect x={10} width={30} height={16} fill="#000" fillOpacity={PATTERNS[n].shade} />
						<path d={SWATCH[n]} stroke="#000" strokeWidth={1.4} />
						<rect x={10} width={30} height={16} fill="none" stroke="#000" strokeWidth={n + 1} />
						<Badge n={n + 1} x={25} y={8} scale={0.75} />
						{lines([text], 48, 12, 10.5)}
					</g>
				))}
				{kind === "cat" && lines(SEVERE_NOTE, 10, 478, 10)}
			</g>
		</svg>
	);
}
