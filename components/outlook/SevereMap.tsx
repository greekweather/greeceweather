import { FONT } from "@/components/outlook/parts";
import { LAND_PATH } from "@/lib/outlook/basemap";
import { toUnits } from "@/lib/outlook/geo";
import { type Area, type Kind, LEVELS } from "@/lib/severe";
import { CATEGORY_LINES, LEGEND, SEVERE_NOTE } from "@/lib/severe-text";

const LEGEND_W = 250;

/** The map of one day and hazard, with its legend on the right. */
export function SevereMap({ area, kind, label }: { area?: Area; kind: Kind; label: string }) {
	const [left, top] = toUnits(-14, 71);
	const [right, bottom] = toUnits(43, 34);
	const width = right - left;
	const height = bottom - top;
	const scale = height / 500;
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
				<pattern
					id="severe-hatch"
					width={7 * scale}
					height={7 * scale}
					patternUnits="userSpaceOnUse"
					patternTransform="rotate(45)"
				>
					<line x1="0" y1="0" x2="0" y2={7 * scale} stroke="#000" strokeWidth={2 * scale} />
				</pattern>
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
				<path
					d={area?.hatch ?? ""}
					fill="url(#severe-hatch)"
					fillRule="evenodd"
					stroke="#000"
					strokeWidth={1.8 * scale}
				/>
			</g>
			<g transform={`translate(${right} ${top}) scale(${scale})`}>
				<rect width={LEGEND_W} height={500} fill="#fff" stroke="#16324f" />
				<text x={10} y={18} fontSize={11} fontWeight={700} fill="#a8261c">
					ΜΗ ΕΠΙΣΗΜΟΣ ΧΑΡΤΗΣ
				</text>
				<text x={10} y={36} fontSize={12} fontWeight={700} fill="#16324f">
					{legend.title}
				</text>
				{about}
				{rows}
				{legend.hatch.length > 0 && (
					<g>
						<rect x={10} y={y + 4} width={30} height={16} fill="#fff" stroke="#000" />
						<path
							d={[0, 8, 16].map((d) => `M${12 + d} ${y + 20}l12 -16`).join("")}
							stroke="#000"
							strokeWidth={1.5}
						/>
						{lines(legend.hatch, 48, y + 16, 10.5)}
					</g>
				)}
				{kind === "cat" && lines(SEVERE_NOTE, 10, 418, 10)}
			</g>
		</svg>
	);
}
