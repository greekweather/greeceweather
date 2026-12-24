import { type Field, sample } from "@/lib/pressure-grid";
import { settleTemperatureFactor } from "@/lib/snow-level";

// The numbers behind the snow map of Greece. The server runs the snow estimator on a grid of
// points (see lib/snow-source.ts) and sends, for every point and time, where the snow, the sleet
// and the settling start. Here those are turned into the chances at the height of the terrain,
// and the terrain itself (a height model) is read from map tiles.

/** What /api/weather/greece-snow returns. Heights in metres, temperatures and rates in tenths. */
export type SnowMapData = {
	updated: string;
	model: string;
	lat0: number;
	lon0: number;
	step: number;
	rows: number;
	cols: number;
	times: number[];
	/** the height of the model's own terrain at every point, m */
	elev: number[];
	/** for every frame, one list of numbers over the points */
	snow: number[][];
	rain: number[][];
	acc: number[][];
	spread: number[][];
	/** chance of ice in the cloud, 0 – 100 */
	ice: number[][];
	/** 1: a warm layer lies over cold air */
	warm: number[][];
	/** the temperature at sea level, ×10 */
	t0: number[][];
	/** how fast the temperature falls with height, K/km ×10 */
	lapse: number[][];
	/** precipitation, mm/h ×10 */
	pr: number[][];
};

export const MISSING = -32768;

export const GREECE = { lat0: 34, lat1: 42, lon0: 19, lon1: 30 } as const;

export type Column = {
	snow: number;
	rain: number;
	acc: number;
	spread: number;
	ice: number;
	warm: number;
	t0: number;
	lapse: number;
	pr: number;
};

export type Chances = {
	snow: number;
	sleet: number;
	rain: number;
	freezing: number;
	pellets: number;
	/** the chance that snow settles at this height */
	settle: number;
	/** the air temperature at this height, °C */
	temperature: number;
};

const logistic = (x: number) => 1 / (1 + Math.exp(-x));

/**
 * What falls at a height (m), for one point of the grid: the same reasoning as the snow tool,
 * from the heights it found. Snow is the most likely above `snow`, rain below `rain`, and in
 * between it is sleet; the uncertainty widens each limit. Without ice in the cloud it is liquid,
 * and a warm layer over cold air makes ice pellets and freezing rain.
 */
export function chancesAt(column: Column, z: number): Chances {
	const scale = Math.hypot(64, 0.4 * column.spread);
	// A limit at the lowest height of the calculation (-100 m) only says "at least this cold":
	// it is taken further down, so that low ground is not shown as less sure than it is.
	const snowLimit = column.snow <= -100 ? column.snow - 350 : column.snow;
	const rainLimit = column.rain <= -100 ? column.rain - 200 : column.rain;
	const settleLimit = column.acc <= -100 ? column.acc - 300 : column.acc;
	let snow = logistic((z - snowLimit) / scale);
	let rain = logistic((rainLimit - z) / scale);
	let sleet = Math.max(0, 1 - snow - rain);
	const ice = Math.min(1, Math.max(0, column.ice / 100));
	const noIce = (snow + sleet) * (1 - ice);

	snow *= ice;
	sleet *= ice;

	const temperature = column.t0 - (column.lapse * z) / 1000;
	let freezing = 0;
	let pellets = 0;

	if (temperature <= 0.5) freezing += noIce;
	else rain += noIce;

	const warmWeight = column.warm >= 0.5 && temperature <= 0.5 ? 0.7 : 0;

	if (warmWeight > 0) {
		const moved = (snow + sleet) * warmWeight;

		snow *= 1 - warmWeight;
		sleet *= 1 - warmWeight;
		pellets += moved * 0.5;
		freezing += moved * 0.5;
	}

	const sum = snow + sleet + rain + freezing + pellets || 1;
	const settle =
		Math.min(logistic((z - settleLimit) / scale), (snow + sleet) / sum) *
		(1 - warmWeight) *
		settleTemperatureFactor(temperature);

	return {
		snow: snow / sum,
		sleet: sleet / sum,
		rain: rain / sum,
		freezing: freezing / sum,
		pellets: pellets / sum,
		settle,
		temperature,
	};
}

export type Kind = "snow" | "sleet" | "rain" | "freezing" | "pellets";

export const KIND_LABEL: Record<Kind, string> = {
	snow: "Χιόνι",
	sleet: "Χιονόνερο",
	rain: "Βροχή ή ψιλόβροχο",
	freezing: "Παγωμένη βροχή ή ψιλόβροχο",
	pellets: "Παγοκόκκοι",
};

export const KIND_COLOR: Record<Kind, [number, number, number]> = {
	snow: [222, 238, 255],
	sleet: [150, 112, 232],
	rain: [60, 170, 110],
	freezing: [220, 60, 60],
	pellets: [235, 140, 60],
};

export function mostLikely(chances: Chances): { kind: Kind; probability: number } {
	let best: Kind = "rain";
	let probability = -1;

	for (const kind of ["snow", "sleet", "rain", "freezing", "pellets"] as const) {
		if (chances[kind] > probability) {
			best = kind;
			probability = chances[kind];
		}
	}

	return { kind: best, probability };
}

// ---- the terrain ---------------------------------------------------------------------------------

export type Dem = Field;

export const DEM_ZOOM = 6;

// the tiles that cover Greece, and nothing else (the server only serves these)
export const DEM_TILES = { x: [35, 37], y: [23, 25] } as const;

/** Where a place is on the world map of tiles at zoom z: fractional tile numbers. */
export function tilePosition(lat: number, lon: number, z = DEM_ZOOM): { x: number; y: number } {
	const n = 2 ** z;
	const rad = (lat * Math.PI) / 180;

	return {
		x: ((lon + 180) / 360) * n,
		y: ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n,
	};
}

/**
 * A height model on a regular grid, from terrain tiles in the Terrarium encoding (the height is
 * red × 256 + green + blue / 256 − 32768). `tiles` maps "x/y" to the pixels of the tile.
 * The sea is at 0: depths are cut off.
 */
export function demFromTiles(
	tiles: Map<string, { width: number; height: number; data: Uint8ClampedArray }>,
	step: number,
): Dem | null {
	const rows = Math.round((GREECE.lat1 - GREECE.lat0) / step) + 1;
	const cols = Math.round((GREECE.lon1 - GREECE.lon0) / step) + 1;
	const data = new Float32Array(rows * cols);
	let found = 0;

	const height = (x: number, y: number): number | null => {
		const tile = tiles.get(`${Math.floor(x)}/${Math.floor(y)}`);

		if (!tile) return null;

		const px = Math.min(
			tile.width - 1,
			Math.max(0, Math.round((x - Math.floor(x)) * tile.width - 0.5)),
		);
		const py = Math.min(
			tile.height - 1,
			Math.max(0, Math.round((y - Math.floor(y)) * tile.height - 0.5)),
		);
		const i = (py * tile.width + px) * 4;

		return tile.data[i] * 256 + tile.data[i + 1] + tile.data[i + 2] / 256 - 32768;
	};

	for (let r = 0; r < rows; r += 1) {
		for (let c = 0; c < cols; c += 1) {
			const lat = GREECE.lat0 + r * step;
			const lon = GREECE.lon0 + c * step;

			// the average of a few points around, so that a narrow ridge is not missed or exaggerated
			let sum = 0;
			let count = 0;

			for (const [dr, dc] of [
				[0, 0],
				[0.3, 0],
				[-0.3, 0],
				[0, 0.3],
				[0, -0.3],
			]) {
				const position = tilePosition(lat + dr * step, lon + dc * step);
				const h = height(position.x, position.y);

				if (h !== null) {
					sum += Math.max(0, h);
					count += 1;
				}
			}

			if (count > 0) {
				data[r * cols + c] = sum / count;
				found += 1;
			}
		}
	}

	return found > rows * cols * 0.9
		? { rows, cols, lat0: GREECE.lat0, lon0: GREECE.lon0, step, data }
		: null;
}

/** The height of the terrain at a place, m. */
export const terrainAt = (dem: Dem, lat: number, lon: number) => sample(dem, lat, lon);

// ---- places on the map -------------------------------------------------------------------------------

export const PLACES: {
	name: string;
	lat: number;
	lon: number;
	kind: "city" | "peak";
	height?: number;
}[] = [
	{ name: "Αθήνα", lat: 37.98, lon: 23.73, kind: "city" },
	{ name: "Θεσσαλονίκη", lat: 40.64, lon: 22.94, kind: "city" },
	{ name: "Πάτρα", lat: 38.25, lon: 21.73, kind: "city" },
	{ name: "Ηράκλειο", lat: 35.34, lon: 25.14, kind: "city" },
	{ name: "Ιωάννινα", lat: 39.67, lon: 20.85, kind: "city" },
	{ name: "Λάρισα", lat: 39.64, lon: 22.42, kind: "city" },
	{ name: "Καβάλα", lat: 40.94, lon: 24.41, kind: "city" },
	{ name: "Ρόδος", lat: 36.43, lon: 28.22, kind: "city" },
	{ name: "Καλαμάτα", lat: 37.04, lon: 22.11, kind: "city" },
	{ name: "Όλυμπος", lat: 40.085, lon: 22.358, kind: "peak", height: 2917 },
	{ name: "Σμόλικας", lat: 40.09, lon: 20.92, kind: "peak", height: 2637 },
	{ name: "Παρνασσός", lat: 38.53, lon: 22.62, kind: "peak", height: 2457 },
	{ name: "Ταΰγετος", lat: 36.95, lon: 22.36, kind: "peak", height: 2404 },
	{ name: "Ψηλορείτης", lat: 35.22, lon: 24.77, kind: "peak", height: 2456 },
	{ name: "Πάρνηθα", lat: 38.16, lon: 23.74, kind: "peak", height: 1413 },
];
