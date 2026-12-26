// The numbers behind the 3D pressure map: the grid the server sends, smoothing it, the isobars
// (marching squares), the centres of the highs and lows, the colours, and the 3D projection.
// Everything here is plain functions, so it can be tested without a browser.

/** What /api/weather/pressure returns. Pressure in tenths of a hPa, wind in tenths of m/s. */
export type PressureData = {
	updated: string;
	model: string;
	lat0: number;
	lon0: number;
	step: number;
	rows: number;
	cols: number;
	/** unix seconds of every frame */
	times: number[];
	msl: number[][];
	/** precipitation (r) and its snowfall (s) of the last 3 and 6 hours: mm * 10 and cm * 10 */
	/** dust and particles, ug/m3 * 10 */
	dust?: number[][];
	pm10?: number[][];
	pm25?: number[][];
	/** temperature of the chosen level, C * 10 */
	temp?: number[][];
	/** precipitation by type (see PTYPES), mm/h * 10: [type][frame][point] */
	types?: number[][][];
	/** gusts, m/s * 10 */
	g?: number[][];
	/** waves: height (m * 10), direction of travel (unit vector * 10) and land mask (10: land) */
	wave?: number[][];
	waveU?: number[][];
	waveV?: number[][];
	land?: number[];
	r3?: number[][];
	s3?: number[][];
	r6?: number[][];
	s6?: number[][];
	/** sea level pressure, only when `msl` holds the temperature at 850 hPa */
	p?: number[][];
	u: number[][];
	v: number[][];
};

export type Field = {
	rows: number;
	cols: number;
	lat0: number;
	lon0: number;
	step: number;
	data: Float32Array;
};

const MISSING = -32768;

export function toField(data: PressureData, values: number[], scale = 10): Field {
	const out = new Float32Array(values.length);

	for (let i = 0; i < values.length; i += 1) {
		out[i] = values[i] === MISSING ? Number.NaN : values[i] / scale;
	}

	return {
		rows: data.rows,
		cols: data.cols,
		lat0: data.lat0,
		lon0: data.lon0,
		step: data.step,
		data: out,
	};
}

/** Blends two frames: t = 0 is `a`, t = 1 is `b`. */
export function blend(a: Field, b: Field, t: number): Field {
	const out = new Float32Array(a.data.length);

	for (let i = 0; i < out.length; i += 1) out[i] = a.data[i] + (b.data[i] - a.data[i]) * t;

	return { ...a, data: out };
}

/** The value at a place, between the four nearest points of the grid. */
export function sample(field: Field, lat: number, lon: number): number {
	const fr = Math.min(field.rows - 1.0001, Math.max(0, (lat - field.lat0) / field.step));
	const fc = Math.min(field.cols - 1.0001, Math.max(0, (lon - field.lon0) / field.step));
	const r = Math.floor(fr);
	const c = Math.floor(fc);
	const tr = fr - r;
	const tc = fc - c;
	const at = (rr: number, cc: number) => field.data[rr * field.cols + cc];

	return (
		at(r, c) * (1 - tr) * (1 - tc) +
		at(r + 1, c) * tr * (1 - tc) +
		at(r, c + 1) * (1 - tr) * tc +
		at(r + 1, c + 1) * tr * tc
	);
}

// Catmull-Rom: a smooth curve through four neighbours, at t between the middle two.
const cubic = (p0: number, p1: number, p2: number, p3: number, t: number) =>
	p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));

/** A finer grid with the same values at the old points and smooth curves between them. */
export function upsample(field: Field, factor: number): Field {
	const rows = (field.rows - 1) * factor + 1;
	const cols = (field.cols - 1) * factor + 1;
	const out = new Float32Array(rows * cols);
	const clampR = (r: number) => Math.min(field.rows - 1, Math.max(0, r));
	const clampC = (c: number) => Math.min(field.cols - 1, Math.max(0, c));
	const old = (r: number, c: number) => field.data[clampR(r) * field.cols + clampC(c)];

	for (let r = 0; r < rows; r += 1) {
		const fr = r / factor;
		const r0 = Math.floor(fr);
		const tr = fr - r0;

		for (let c = 0; c < cols; c += 1) {
			const fc = c / factor;
			const c0 = Math.floor(fc);
			const tc = fc - c0;
			const rowsValues: number[] = [];

			for (let dr = -1; dr <= 2; dr += 1) {
				rowsValues.push(
					cubic(
						old(r0 + dr, c0 - 1),
						old(r0 + dr, c0),
						old(r0 + dr, c0 + 1),
						old(r0 + dr, c0 + 2),
						tc,
					),
				);
			}

			out[r * cols + c] = cubic(rowsValues[0], rowsValues[1], rowsValues[2], rowsValues[3], tr);
		}
	}

	return { rows, cols, lat0: field.lat0, lon0: field.lon0, step: field.step / factor, data: out };
}

export type Polyline = { level: number; points: [number, number][] };

/**
 * The isobars: for every level (a multiple of `interval`) the lines along which the field is
 * equal to it, as lists of [lat, lon] points. Marching squares, joined into long lines.
 */
export function isobars(field: Field, interval: number): Polyline[] {
	let min = Number.POSITIVE_INFINITY;
	let max = Number.NEGATIVE_INFINITY;

	for (const value of field.data) {
		if (value < min) min = value;
		if (value > max) max = value;
	}

	const lines: Polyline[] = [];

	for (let level = Math.ceil(min / interval) * interval; level <= max; level += interval) {
		lines.push(...contourLines(field, level));
	}

	return lines;
}

/** The lines along which the field equals `level`, as lists of [lat, lon] points. */
export function contourLines(field: Field, level: number): Polyline[] {
	const segments: [number, number, number, number][] = [];

	for (let r = 0; r < field.rows - 1; r += 1) {
		for (let c = 0; c < field.cols - 1; c += 1) {
			const a = field.data[r * field.cols + c]; // south-west
			const b = field.data[r * field.cols + c + 1]; // south-east
			const d = field.data[(r + 1) * field.cols + c]; // north-west
			const e = field.data[(r + 1) * field.cols + c + 1]; // north-east

			if (Number.isNaN(a + b + d + e)) continue;

			const code =
				(a > level ? 1 : 0) | (b > level ? 2 : 0) | (e > level ? 4 : 0) | (d > level ? 8 : 0);

			if (code === 0 || code === 15) continue;

			const lat = field.lat0 + r * field.step;
			const lon = field.lon0 + c * field.step;
			const s = field.step;
			// where the line crosses each side of the cell
			const south = (): [number, number] => [lat, lon + (s * (level - a)) / (b - a)];
			const east = (): [number, number] => [lat + (s * (level - b)) / (e - b), lon + s];
			const north = (): [number, number] => [lat + s, lon + (s * (level - d)) / (e - d)];
			const west = (): [number, number] => [lat + (s * (level - a)) / (d - a), lon];

			const add = (p: [number, number], q: [number, number]) =>
				segments.push([p[0], p[1], q[0], q[1]]);

			switch (code) {
				case 1:
				case 14:
					add(west(), south());
					break;
				case 2:
				case 13:
					add(south(), east());
					break;
				case 3:
				case 12:
					add(west(), east());
					break;
				case 4:
				case 11:
					add(east(), north());
					break;
				case 6:
				case 9:
					add(south(), north());
					break;
				case 7:
				case 8:
					add(west(), north());
					break;
				case 5: {
					// a saddle: decided by the value in the middle of the cell
					const middle = (a + b + d + e) / 4;

					if (middle > level) {
						add(west(), north());
						add(south(), east());
					} else {
						add(west(), south());
						add(east(), north());
					}
					break;
				}
				case 10: {
					const middle = (a + b + d + e) / 4;

					if (middle > level) {
						add(west(), south());
						add(east(), north());
					} else {
						add(west(), north());
						add(south(), east());
					}
					break;
				}
				default:
					break;
			}
		}
	}

	return joinSegments(segments).map((points) => ({ level, points }));
}

// Joins the short segments of one level into long lines, by their end points.
function joinSegments(segments: [number, number, number, number][]): [number, number][][] {
	const key = (lat: number, lon: number) => `${Math.round(lat * 1e4)},${Math.round(lon * 1e4)}`;
	const ends = new Map<string, number[]>();

	segments.forEach((segment, index) => {
		for (const k of [key(segment[0], segment[1]), key(segment[2], segment[3])]) {
			const list = ends.get(k);

			if (list) list.push(index);
			else ends.set(k, [index]);
		}
	});

	const used = new Array<boolean>(segments.length).fill(false);
	const lines: [number, number][][] = [];

	const next = (lat: number, lon: number): { index: number; flip: boolean } | null => {
		for (const index of ends.get(key(lat, lon)) ?? []) {
			if (used[index]) continue;

			const segment = segments[index];

			return { index, flip: key(segment[0], segment[1]) !== key(lat, lon) };
		}

		return null;
	};

	for (let i = 0; i < segments.length; i += 1) {
		if (used[i]) continue;

		used[i] = true;

		const first = segments[i];
		const points: [number, number][] = [
			[first[0], first[1]],
			[first[2], first[3]],
		];

		for (const direction of ["forward", "backward"] as const) {
			for (;;) {
				const tip = direction === "forward" ? points[points.length - 1] : points[0];
				const found = next(tip[0], tip[1]);

				if (!found) break;

				used[found.index] = true;

				const segment = segments[found.index];
				const far: [number, number] = found.flip
					? [segment[0], segment[1]]
					: [segment[2], segment[3]];

				if (direction === "forward") points.push(far);
				else points.unshift(far);
			}
		}

		if (points.length >= 3) lines.push(points);
	}

	return lines;
}

export type Center = { kind: "H" | "L"; lat: number; lon: number; pressure: number };

/**
 * The centres of the highs and lows: a point that is the lowest (or highest) within about 7
 * degrees, and clearly lower (or higher) than the ring around it. Pressure in hPa.
 */
export function findCenters(field: Field, radiusDegrees = 7, prominence = 2): Center[] {
	const radius = Math.max(2, Math.round(radiusDegrees / field.step));
	const margin = Math.max(2, Math.round(3 / field.step));
	const found: Center[] = [];
	const at = (r: number, c: number) => field.data[r * field.cols + c];

	for (let r = margin; r < field.rows - margin; r += 1) {
		for (let c = margin; c < field.cols - margin; c += 1) {
			const value = at(r, c);

			if (Number.isNaN(value)) continue;

			let isMin = true;
			let isMax = true;

			for (let dr = -radius; dr <= radius && (isMin || isMax); dr += 1) {
				for (let dc = -radius; dc <= radius; dc += 1) {
					if (dr * dr + dc * dc > radius * radius) continue;

					const rr = r + dr;
					const cc = c + dc;

					if (rr < 0 || cc < 0 || rr >= field.rows || cc >= field.cols) continue;

					const other = at(rr, cc);

					if (other < value) isMin = false;
					if (other > value) isMax = false;
				}
			}

			if (!isMin && !isMax) continue;

			// the ring: eight points around it
			let ring = 0;
			let count = 0;

			for (let k = 0; k < 8; k += 1) {
				const rr = Math.round(r + radius * Math.sin((k * Math.PI) / 4));
				const cc = Math.round(c + radius * Math.cos((k * Math.PI) / 4));

				if (
					rr >= 0 &&
					cc >= 0 &&
					rr < field.rows &&
					cc < field.cols &&
					!Number.isNaN(at(rr, cc))
				) {
					ring += at(rr, cc);
					count += 1;
				}
			}

			if (count < 5) continue;

			const around = ring / count;
			const lat = field.lat0 + r * field.step;
			const lon = field.lon0 + c * field.step;

			if (isMin && !isMax && around - value >= prominence && value < 1018) {
				found.push({ kind: "L", lat, lon, pressure: value });
			} else if (isMax && !isMin && value - around >= prominence && value > 1012) {
				found.push({ kind: "H", lat, lon, pressure: value });
			}
		}
	}

	// two centres close together are one: the more extreme one stays
	found.sort(
		(a, b) =>
			(a.kind === "L" ? a.pressure : -a.pressure) - (b.kind === "L" ? b.pressure : -b.pressure),
	);

	const kept: Center[] = [];

	for (const center of found) {
		const near = kept.some(
			(other) =>
				other.kind === center.kind &&
				Math.hypot(other.lat - center.lat, other.lon - center.lon) < radiusDegrees,
		);

		if (!near) kept.push(center);
	}

	return kept;
}

// ---- colours ---------------------------------------------------------------------------------

const PRESSURE_STOPS: [number, [number, number, number]][] = [
	[910, [190, 80, 190]],
	[935, [140, 40, 130]],
	[950, [95, 5, 60]],
	[965, [140, 20, 45]],
	[985, [214, 75, 70]],
	[1003, [240, 175, 150]],
	[1013, [236, 236, 236]],
	[1023, [176, 203, 236]],
	[1036, [90, 140, 212]],
	[1048, [28, 66, 170]],
	[1058, [40, 30, 130]],
	[1075, [95, 70, 165]],
];

function ramp(
	stops: [number, [number, number, number]][],
	value: number,
): [number, number, number] {
	if (value <= stops[0][0]) return stops[0][1];

	for (let i = 1; i < stops.length; i += 1) {
		if (value <= stops[i][0]) {
			const [v0, c0] = stops[i - 1];
			const [v1, c1] = stops[i];
			const t = (value - v0) / (v1 - v0);

			return [
				c0[0] + (c1[0] - c0[0]) * t,
				c0[1] + (c1[1] - c0[1]) * t,
				c0[2] + (c1[2] - c0[2]) * t,
			];
		}
	}

	return stops[stops.length - 1][1];
}

/** The colour of a surface at a pressure: reds for lows, blues for highs. */
export const pressureColor = (hPa: number) => ramp(PRESSURE_STOPS, hPa);

const TEMPERATURE_STOPS: [number, [number, number, number]][] = [
	[-40, [235, 220, 245]],
	[-30, [125, 50, 165]],
	[-20, [65, 65, 180]],
	[-10, [40, 130, 215]],
	[-2, [165, 220, 240]],
	[3, [195, 230, 165]],
	[10, [245, 230, 100]],
	[20, [245, 140, 45]],
	[30, [210, 45, 45]],
	[40, [115, 10, 50]],
	[46, [200, 90, 150]],
];
// a smooth blend, every value its own shade, covering everything from Arctic cold to Mediterranean heat
export const TEMP_BANDS = Array.from({ length: 17 }, (_, i) => -40 + i * 5);
export const temperatureColor = (celsius: number) => ramp(TEMPERATURE_STOPS, celsius);
// arrows over a surface that shows something else are greys, so no two legends share colours
export const arrowColor = (metresPerSecond: number, upper = false): [number, number, number] =>
	ramp(
		[
			[0, [255, 255, 255]],
			[0.3, [250, 222, 160]],
			[0.6, [222, 145, 70]],
			[1, [135, 70, 35]],
		],
		Math.min(1, metresPerSecond / (upper ? 60 : 30)),
	);
export const RAIN_LEVELS = [0.2, 1, 3, 7, 15, 30, 50, 80, 120];
export const RAIN_COLORS: [number, number, number][] = [
	[170, 215, 245],
	[90, 170, 235],
	[35, 110, 210],
	[40, 165, 80],
	[245, 210, 40],
	[240, 130, 30],
	[215, 40, 40],
	[105, 40, 25],
	[150, 75, 45],
];
export const SNOW_LEVELS = [0.1, 1, 5, 10, 20, 30, 50, 80, 120]; // cm
export const SNOW_COLORS: [number, number, number][] = [
	[255, 214, 240],
	[250, 170, 225],
	[235, 120, 205],
	[210, 75, 185],
	[175, 45, 170],
	[135, 30, 160],
	[100, 20, 135],
	[65, 10, 105],
	[105, 60, 175],
];
export const DRY_COLOR: [number, number, number] = [226, 229, 224];
const blendLevels = (levels: number[], colors: [number, number, number][], value: number) =>
	ramp(
		levels.map((level, i) => [level, colors[i]] as [number, [number, number, number]]),
		value,
	);

export function rainColor(mm: number, snowCm: number): [number, number, number] {
	// 7 cm of snow hold about 10 mm of water: mostly snow is drawn by its depth
	const snowy = snowCm / 0.7 > mm / 2;
	const levels = snowy ? SNOW_LEVELS : RAIN_LEVELS;
	const value = snowy ? snowCm : mm;
	if (value < levels[0]) return DRY_COLOR;
	return blendLevels(levels, snowy ? SNOW_COLORS : RAIN_COLORS, value);
}

export type Particles = "dust" | "pm10" | "pm25";
// lower bound of each band in ug/m3: fine particles are harmful at far smaller amounts
export const AIR_LEVELS: Record<Particles, number[]> = {
	dust: [10, 25, 50, 100, 200, 400, 800],
	pm10: [20, 40, 50, 100, 150, 300, 600],
	pm25: [10, 20, 25, 50, 75, 150, 300],
};
export const AIR_COLORS: [number, number, number][] = [
	[250, 235, 160],
	[245, 200, 80],
	[235, 145, 40],
	[210, 85, 30],
	[165, 40, 35],
	[110, 20, 70],
	[150, 55, 140],
];
export function airColor(value: number, kind: Particles): [number, number, number] {
	if (value < 0) return [150, 155, 160]; // no data
	if (value < AIR_LEVELS[kind][0]) return DRY_COLOR;
	return blendLevels(AIR_LEVELS[kind], AIR_COLORS, value);
}

// The levels of the combined map. `iso` is what the lines and the relief show, `mid` its usual
// value, `shift` moves the temperature colours so that each level uses the whole scale.
export const LEVELS = {
	sfc: {
		label: "Επιφάνεια",
		iso: "pressure_msl",
		temp: "temperature_2m",
		wind: "10m",
		mid: 1013,
		relief: 1,
		shift: 0,
		lines: "Πίεση (hPa)",
	},
	l850: {
		label: "850 hPa",
		iso: "geopotential_height_850hPa",
		temp: "temperature_850hPa",
		wind: "850hPa",
		mid: 146,
		relief: 1.5,
		shift: 0,
		lines: "Ύψος (dam)",
	},
	l500: {
		label: "500 hPa",
		iso: "geopotential_height_500hPa",
		temp: "temperature_500hPa",
		wind: "500hPa",
		mid: 552,
		relief: 0.9,
		shift: 22,
		lines: "Ύψος (dam)",
	},
	l250: {
		label: "250 hPa",
		iso: "geopotential_height_250hPa",
		temp: "temperature_250hPa",
		wind: "250hPa",
		mid: 1040,
		relief: 0.6,
		shift: 52,
		lines: "Ύψος (dam)",
	},
} as const;
export type Level = keyof typeof LEVELS;
export const levelOf = (kind: string) => (kind in LEVELS ? LEVELS[kind as Level] : null);

export type Scale = {
	levels: number[];
	colors: [number, number, number][];
	unit: string;
	title: string;
};
export const SCALES: Record<"gust" | "waves" | "zero", Scale> = {
	zero: {
		title: "Ύψος ισόθερμης 0 °C",
		unit: "m",
		levels: [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50], // hundreds
		colors: [
			[95, 40, 140],
			[60, 70, 180],
			[40, 120, 210],
			[60, 175, 220],
			[150, 220, 230],
			[180, 225, 150],
			[245, 230, 100],
			[245, 175, 55],
			[230, 105, 45],
			[200, 40, 45],
			[110, 10, 40],
		],
	},
	gust: {
		title: "Ριπές ανέμου",
		unit: "km/h",
		levels: [0, 30, 50, 65, 80, 90, 105, 120, 150, 180, 210, 240],
		colors: [
			[232, 242, 250],
			[170, 215, 245],
			[70, 165, 225],
			[50, 170, 90],
			[245, 215, 45],
			[240, 145, 30],
			[215, 45, 40],
			[150, 20, 120],
			[70, 10, 70],
			[190, 80, 190],
			[215, 130, 210],
			[245, 200, 240],
		],
	},
	waves: {
		title: "Ύψος κύματος",
		unit: "m",
		levels: [0, 0.5, 1, 1.5, 2.5, 4, 6, 9, 14],
		colors: [
			[205, 235, 250],
			[140, 205, 240],
			[60, 160, 220],
			[40, 170, 110],
			[245, 210, 40],
			[240, 130, 30],
			[215, 40, 40],
			[110, 20, 110],
			[175, 70, 180],
		],
	},
};
export const LAND_COLOR: [number, number, number] = [196, 190, 172];
export function scaleColor(value: number, scale: Scale): [number, number, number] {
	return blendLevels(scale.levels, scale.colors, value);
}

/** The wind scale of the map, and of its legend: speed in m/s, colour. */
export const WIND_STOPS: [number, [number, number, number]][] = [
	[0, [120, 170, 215]],
	[5, [50, 130, 200]],
	[10, [40, 170, 100]],
	[15, [215, 190, 0]],
	[20, [240, 140, 0]],
	[25, [225, 50, 50]],
	[32, [170, 30, 140]],
	[40, [100, 25, 130]],
	[50, [185, 90, 200]],
];

// upper-level winds are far stronger than surface ones: a wider scale (m/s)
export const UPPER_WIND_STOPS: typeof WIND_STOPS = [
	[0, [120, 170, 215]],
	[10, [50, 130, 200]],
	[20, [40, 170, 100]],
	[30, [215, 190, 0]],
	[40, [240, 140, 0]],
	[50, [225, 50, 50]],
	[65, [170, 30, 140]],
	[80, [100, 25, 130]],
	[100, [185, 90, 200]],
];

export const windColor = (metresPerSecond: number, upper = false) =>
	ramp(upper ? UPPER_WIND_STOPS : WIND_STOPS, metresPerSecond);

export const rgb = (color: [number, number, number], alpha = 1) =>
	`rgba(${Math.round(color[0])},${Math.round(color[1])},${Math.round(color[2])},${alpha})`;

// ---- borders ---------------------------------------------------------------------------------

/** The lines of a TopoJSON world map (world-atlas): every arc is a line of [lon, lat] points. */
export function topoArcs(topo: {
	transform?: { scale: [number, number]; translate: [number, number] };
	arcs: [number, number][][];
}): [number, number][][] {
	const [sx, sy] = topo.transform?.scale ?? [1, 1];
	const [tx, ty] = topo.transform?.translate ?? [0, 0];

	return topo.arcs.map((arc) => {
		let x = 0;
		let y = 0;

		return arc.map(([dx, dy]) => {
			x += dx;
			y += dy;

			return [x * sx + tx, y * sy + ty] as [number, number];
		});
	});
}

// ---- the 3D view -----------------------------------------------------------------------------

export type View = {
	/** rotation around the vertical axis, radians (0: north is up) */
	yaw: number;
	/** the angle of the camera above the horizon, radians (π/2: straight down) */
	elevation: number;
	/** pixels per degree of latitude at the centre */
	zoom: number;
	/** metres... in map units: how much a hPa lifts the surface */
	height: number;
	width: number;
	heightPx: number;
	centerLat: number;
	centerLon: number;
};

const CAMERA_DISTANCE = 140;

/** Where a place and a height are on the screen, and how far from the camera (larger: closer). */
export function project(
	view: View,
	lat: number,
	lon: number,
	z: number,
): { x: number; y: number; depth: number } {
	const kx = Math.cos((view.centerLat * Math.PI) / 180);
	const X = (lon - view.centerLon) * kx;
	const Y = lat - view.centerLat;
	const cos = Math.cos(view.yaw);
	const sin = Math.sin(view.yaw);
	const x1 = X * cos - Y * sin;
	const y1 = X * sin + Y * cos;
	const sinE = Math.sin(view.elevation);
	const cosE = Math.cos(view.elevation);
	const up = y1 * sinE + z * cosE;
	const depth = -y1 * cosE + z * sinE;
	const scale = (view.zoom * CAMERA_DISTANCE) / (CAMERA_DISTANCE - depth);

	return { x: view.width / 2 + x1 * scale, y: view.heightPx / 2 - up * scale, depth };
}

/** The height of the surface (map units) at a pressure. */
export const surfaceHeight = (view: View, hPa: number) => (hPa - 1013.25) * view.height;

export function formatFrame(unixSeconds: number): string {
	return new Intl.DateTimeFormat("el-GR", {
		timeZone: "Europe/Athens",
		weekday: "short",
		day: "numeric",
		month: "numeric",
		hour: "2-digit",
		minute: "2-digit",
		hourCycle: "h23",
	}).format(new Date(unixSeconds * 1000));
}

/** the outlines of the countries, to paint land over a sea map */
export function topoRings(topo: {
	arcs: [number, number][][];
	transform?: { scale: [number, number]; translate: [number, number] };
	objects: Record<string, { geometries?: { type: string; arcs: number[][] | number[][][] }[] }>;
}): [number, number][][] {
	const arcs = topoArcs(topo);
	const ring = (ids: number[]) =>
		ids.flatMap((id) => (id < 0 ? [...arcs[~id]].reverse() : arcs[id]));

	return Object.values(topo.objects)
		.flatMap((object) => object.geometries ?? [])
		.flatMap((shape) =>
			shape.type === "Polygon"
				? (shape.arcs as number[][]).map(ring)
				: (shape.arcs as number[][][]).flat().map(ring),
		);
}

export const PTYPES: {
	label: string;
	light: [number, number, number];
	heavy: [number, number, number];
}[] = [
	{ label: "Βροχή", light: [185, 230, 170], heavy: [15, 110, 55] },
	{ label: "Χιονόνερο", light: [180, 232, 235], heavy: [0, 120, 135] },
	{ label: "Χιόνι", light: [190, 205, 250], heavy: [50, 60, 180] },
	{ label: "Παγωμένη βροχή", light: [250, 195, 230], heavy: [180, 30, 130] },
	{ label: "Καταιγίδα", light: [255, 215, 120], heavy: [200, 45, 25] },
];
