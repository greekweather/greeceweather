import type { SoundingPoint } from "@/lib/snow-level";

// A skew-T log-p diagram of the sounding that was read: temperature in red, dew point in green,
// the 0 °C isotherm dashed, and the heights the tool found marked across it.

const W = 560;
const H = 440;
const LEFT = 46;
const RIGHT = 14;
const TOP = 12;
const BOTTOM = 30;
const P_BOTTOM = 1050;
const P_TOP = 300;
const T_MIN = -35;
const T_MAX = 45;
const SKEW = 40; // °C of shift for every unit of ln(p): about 45° isotherms

const PW = W - LEFT - RIGHT;
const PH = H - TOP - BOTTOM;

const y = (p: number) =>
	TOP + (PH * (Math.log(p) - Math.log(P_TOP))) / (Math.log(P_BOTTOM) - Math.log(P_TOP));
const x = (t: number, p: number) =>
	LEFT + (PW * (t - T_MIN + SKEW * Math.log(P_BOTTOM / p))) / (T_MAX - T_MIN);

// the pressure at a height, between the points of the sounding
function pressureAt(points: SoundingPoint[], z: number): number | null {
	for (let i = 1; i < points.length; i += 1) {
		const a = points[i - 1];
		const b = points[i];

		if (z >= a.z && z <= b.z && b.z > a.z) {
			const fraction = (z - a.z) / (b.z - a.z);

			return Math.exp(Math.log(a.p) + (Math.log(b.p) - Math.log(a.p)) * fraction);
		}
	}

	return null;
}

const line = (points: SoundingPoint[], pick: (point: SoundingPoint) => number | undefined) =>
	points
		.filter((point) => point.p >= P_TOP && pick(point) !== undefined)
		.map(
			(point, index) =>
				`${index === 0 ? "M" : "L"}${x(pick(point) as number, point.p).toFixed(1)},${y(point.p).toFixed(1)}`,
		)
		.join(" ");

export function SkewT({
	points,
	levels = [],
}: {
	points: SoundingPoint[];
	levels?: { label: string; z: number }[];
}) {
	const isotherms = [];

	for (let t = -100; t <= 50; t += 10) isotherms.push(t);

	return (
		<svg
			className="tool-skewt"
			viewBox={`0 0 ${W} ${H}`}
			role="img"
			aria-label="Διάγραμμα skew-T του ηχητικού που διαβάστηκε"
		>
			<title>Skew-T</title>
			<defs>
				<clipPath id="skewt-clip">
					<rect x={LEFT} y={TOP} width={PW} height={PH} />
				</clipPath>
			</defs>

			<rect x={LEFT} y={TOP} width={PW} height={PH} className="skewt-frame" />

			<g clipPath="url(#skewt-clip)">
				{isotherms.map((t) => (
					<line
						key={t}
						x1={x(t, P_BOTTOM)}
						y1={y(P_BOTTOM)}
						x2={x(t, P_TOP)}
						y2={y(P_TOP)}
						className={t === 0 ? "skewt-zero" : "skewt-grid"}
					/>
				))}

				{[1000, 925, 850, 700, 500, 400].map((p) => (
					<line key={p} x1={LEFT} x2={LEFT + PW} y1={y(p)} y2={y(p)} className="skewt-grid" />
				))}

				{levels.map((level) => {
					const p = pressureAt(points, level.z);

					return p ? (
						<g key={level.label}>
							<line x1={LEFT} x2={LEFT + PW} y1={y(p)} y2={y(p)} className="skewt-level" />
							<text x={LEFT + PW - 4} y={y(p) - 4} textAnchor="end" className="skewt-label">
								{level.label}
							</text>
						</g>
					) : null;
				})}

				<path d={line(points, (point) => point.td)} className="skewt-dew" />
				<path d={line(points, (point) => point.t)} className="skewt-temp" />
			</g>

			{[1000, 925, 850, 700, 500, 400, 300].map((p) => (
				<text key={p} x={LEFT - 6} y={y(p) + 4} textAnchor="end" className="skewt-axis">
					{p}
				</text>
			))}

			{[-30, -20, -10, 0, 10, 20, 30, 40].map((t) => (
				<text key={t} x={x(t, P_BOTTOM)} y={H - 10} textAnchor="middle" className="skewt-axis">
					{t}
				</text>
			))}
		</svg>
	);
}
