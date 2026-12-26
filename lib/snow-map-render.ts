import {
	contourLines,
	type Field,
	type Polyline,
	project,
	rgb,
	sample,
	upsample,
	type View,
} from "@/lib/pressure-grid";
import {
	type Chances,
	type Column,
	chancesAt,
	type Dem,
	GREECE,
	KIND_COLOR,
	mostLikely,
	PLACES,
	type SnowMapData,
} from "@/lib/snow-map";

// Draws the snow map of Greece on two canvases, without any library: the terrain as a surface
// (heights exaggerated), coloured by what falls there (or the chance of snow, or of settling),
// with the lines where the snow, the rain and the settling start, the coast and borders, and the
// main cities and mountains. The base canvas is drawn when the view or the time changes, the
// overlay (places, the chosen point) every frame.

export type Layer = "type" | "snow" | "settle";

export type Lines = {
	snow: boolean;
	rain: boolean;
	settle: boolean;
	borders: boolean;
	places: boolean;
};

type Ctx = CanvasRenderingContext2D;
type Rgb = [number, number, number];

const VARIABLES = ["snow", "rain", "acc", "spread", "ice", "warm", "t0", "lapse", "pr"] as const;
type Variable = (typeof VARIABLES)[number];

const LIGHT = {
	bg: "#eaf0f7",
	text: "#1f2937",
	halo: "rgba(255,255,255,0.9)",
	border: "rgba(8,12,24,0.95)",
	borderHalo: "rgba(255,255,255,0.55)",
	sea: [150, 178, 205] as Rgb,
	badge: "rgba(255,255,255,0.94)",
	snowLine: "#1d4ed8",
	lineHalo: "rgba(255,255,255,0.9)",
};

const DARK = {
	bg: "#0e1621",
	text: "#e5e7eb",
	halo: "rgba(14,22,33,0.9)",
	border: "rgba(255,255,255,0.95)",
	borderHalo: "rgba(0,0,0,0.6)",
	sea: [34, 58, 84] as Rgb,
	badge: "rgba(18,28,42,0.94)",
	snowLine: "#93c5fd",
	lineHalo: "rgba(0,0,0,0.75)",
};

// quiet land, so that the precipitation colours are what stands out
const LAND_STOPS: [number, Rgb][] = [
	[0, [214, 220, 208]],
	[800, [200, 198, 186]],
	[1800, [184, 178, 170]],
	[2900, [236, 236, 236]],
];

const SNOW_RAMP: [number, Rgb][] = [
	[0, [196, 228, 250]],
	[0.5, [70, 140, 235]],
	[1, [28, 60, 190]],
];

const SETTLE_RAMP: [number, Rgb][] = [
	[0, [232, 222, 250]],
	[0.5, [160, 100, 225]],
	[1, [92, 30, 170]],
];

function ramp(stops: [number, Rgb][], value: number): Rgb {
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

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [
	a[0] + (b[0] - a[0]) * t,
	a[1] + (b[1] - a[1]) * t,
	a[2] + (b[2] - a[2]) * t,
];

export const LAYER_RAMPS = { snow: SNOW_RAMP, settle: SETTLE_RAMP };

const LIGHT_DIRECTION = (() => {
	const v = [-0.45, 0.55, 0.7];
	const length = Math.hypot(v[0], v[1], v[2]);

	return [v[0] / length, v[1] / length, v[2] / length];
})();

export type Readout = { lat: number; lon: number; z: number; column: Column; chances: Chances };

export class SnowScene {
	view: View = {
		yaw: 0,
		elevation: 0.9,
		zoom: 80,
		height: 10,
		width: 800,
		heightPx: 560,
		centerLat: 38,
		centerLon: 24.5,
	};

	layer: Layer = "type";
	lines: Lines = { snow: true, rain: false, settle: true, borders: true, places: true };
	dark = false;
	t = 0;
	times: number[] = [];
	borders: [number, number][][] = [];
	selected: { lat: number; lon: number } | null = null;

	private frames: Record<Variable, Float32Array>[] = [];
	private grid: { rows: number; cols: number; lat0: number; lon0: number; step: number } | null =
		null;
	private elevFallback: Dem | null = null;
	private dem: Dem | null = null;
	private stride = 1;
	private preparedKey = "";
	private cur: Record<Variable, Field> | null = null;

	// the mesh: the terrain, one vertex per point of the height model
	private rows = 0;
	private cols = 0;
	private step = 0.1;
	private z = new Float32Array(0);
	private colors = new Float32Array(0);
	private vx = new Float32Array(0);
	private vy = new Float32Array(0);
	private vd = new Float32Array(0);
	private vz = new Float32Array(0);
	private dSnow: Field | null = null;
	private dRain: Field | null = null;
	private dAcc: Field | null = null;
	private lineCache: { snow: Polyline[]; rain: Polyline[]; settle: Polyline[] } = {
		snow: [],
		rain: [],
		settle: [],
	};

	get frameCount() {
		return this.frames.length;
	}

	setData(data: SnowMapData) {
		const scale: Record<Variable, number> = {
			snow: 1,
			rain: 1,
			acc: 1,
			spread: 1,
			ice: 1,
			warm: 1,
			t0: 10,
			lapse: 10,
			pr: 10,
		};

		this.frames = data.times.map((_, f) => {
			const frame = {} as Record<Variable, Float32Array>;

			for (const key of VARIABLES) {
				const source = data[key][f];
				const out = new Float32Array(source.length);

				for (let i = 0; i < source.length; i += 1)
					out[i] = source[i] === -32768 ? Number.NaN : source[i] / scale[key];

				frame[key] = out;
			}

			return frame;
		});
		this.times = data.times;
		this.grid = {
			rows: data.rows,
			cols: data.cols,
			lat0: data.lat0,
			lon0: data.lon0,
			step: data.step,
		};
		this.t = Math.min(this.t, Math.max(0, data.times.length - 1));
		this.preparedKey = "";

		// the terrain of the model itself, in case the finer one cannot be loaded
		const elev: Field = { ...this.grid, data: Float32Array.from(data.elev) };
		const factor = Math.round(data.step / 0.1);

		this.elevFallback = upsample(elev, factor);

		if (!this.dem) this.setDem(this.elevFallback);
	}

	/** The terrain: a height model over Greece, on a regular grid. */
	setDem(dem: Dem) {
		this.dem = dem;
		this.rebuildMesh();
	}

	setBorders(arcs: [number, number][][]) {
		this.borders = arcs.filter((arc) =>
			arc.some(
				([lon, lat]) =>
					lon > GREECE.lon0 - 1 &&
					lon < GREECE.lon1 + 1 &&
					lat > GREECE.lat0 - 1 &&
					lat < GREECE.lat1 + 1,
			),
		);
	}

	resize(width: number, height: number) {
		this.view = { ...this.view, width, heightPx: height };

		const stride = 1;

		if (stride !== this.stride) {
			this.stride = stride;
			this.rebuildMesh();
		}
	}

	private rebuildMesh() {
		const dem = this.dem;

		if (!dem) return;

		this.step = dem.step * this.stride;
		this.rows = Math.floor((dem.rows - 1) / this.stride) + 1;
		this.cols = Math.floor((dem.cols - 1) / this.stride) + 1;

		const count = this.rows * this.cols;

		this.z = new Float32Array(count);

		for (let r = 0; r < this.rows; r += 1) {
			for (let c = 0; c < this.cols; c += 1) {
				this.z[r * this.cols + c] = dem.data[r * this.stride * dem.cols + c * this.stride];
			}
		}

		this.colors = new Float32Array(count * 3);
		this.vx = new Float32Array(count);
		this.vy = new Float32Array(count);
		this.vd = new Float32Array(count);
		this.vz = new Float32Array(count);
		this.preparedKey = "";
	}

	get time(): number {
		const n = this.times.length;

		if (n === 0) return 0;

		const i0 = Math.min(n - 1, Math.floor(this.t));
		const i1 = Math.min(n - 1, i0 + 1);

		return this.times[i0] + (this.times[i1] - this.times[i0]) * (this.t - i0);
	}

	private blended(): Record<Variable, Field> | null {
		const grid = this.grid;

		if (!grid || this.frames.length === 0) return null;

		const n = this.frames.length;
		const t = Math.min(n - 1, Math.max(0, this.t));
		const i0 = Math.floor(t);
		const i1 = Math.min(n - 1, i0 + 1);
		const f = t - i0;
		const out = {} as Record<Variable, Field>;

		for (const key of VARIABLES) {
			const a = this.frames[i0][key];
			const b = this.frames[i1][key];
			const data = new Float32Array(a.length);

			for (let i = 0; i < data.length; i += 1) data[i] = a[i] + (b[i] - a[i]) * f;

			out[key] = { ...grid, data };
		}

		return out;
	}

	/** The numbers of the grid at a place, blended between the points around it. */
	private columnAt(lat: number, lon: number): Column | null {
		const cur = this.cur;

		if (!cur) return null;

		const warm = sample(cur.warm, lat, lon);

		return {
			snow: sample(cur.snow, lat, lon),
			rain: sample(cur.rain, lat, lon),
			acc: sample(cur.acc, lat, lon),
			spread: sample(cur.spread, lat, lon),
			ice: sample(cur.ice, lat, lon),
			warm,
			t0: sample(cur.t0, lat, lon),
			lapse: sample(cur.lapse, lat, lon),
			pr: sample(cur.pr, lat, lon),
		};
	}

	private terrain(lat: number, lon: number): number {
		return this.dem ? Math.max(0, sample(this.dem, lat, lon)) : 0;
	}

	/** What falls at a place now, at the height of its terrain. */
	readout(lat: number, lon: number): Readout | null {
		this.prepare();

		const column = this.columnAt(lat, lon);

		if (!column || Number.isNaN(column.snow)) return null;

		const z = this.terrain(lat, lon);

		return { lat, lon, z, column, chances: chancesAt(column, z) };
	}

	private landColor(z: number, palette: typeof LIGHT): Rgb {
		if (z <= 1) return palette.sea;

		const base = ramp(LAND_STOPS, z);

		return this.dark ? [base[0] * 0.55, base[1] * 0.55, base[2] * 0.55] : base;
	}

	/** The colours of the vertices and the three fields whose zero is a line: for the time and the layer. */
	prepare() {
		const key = `${this.t.toFixed(3)}|${this.layer}|${this.dark}|${this.rows}x${this.cols}`;

		if (key === this.preparedKey || !this.dem) return;

		this.preparedKey = key;

		const cur = this.blended();

		this.cur = cur;

		if (!cur) return;

		const palette = this.dark ? DARK : LIGHT;
		const { rows, cols } = this;
		const dSnow = new Float32Array(rows * cols);
		const dRain = new Float32Array(rows * cols);
		const dAcc = new Float32Array(rows * cols);

		for (let r = 0; r < rows; r += 1) {
			const lat = GREECE.lat0 + r * this.step;

			for (let c = 0; c < cols; c += 1) {
				const i = r * cols + c;
				const lon = GREECE.lon0 + c * this.step;
				const z = this.z[i];
				const column = this.columnAt(lat, lon);
				const land = this.landColor(z, palette);
				let color: Rgb = land;

				if (column && !Number.isNaN(column.snow)) {
					const chances = chancesAt(column, Math.max(0, z));

					dSnow[i] = z - (column.snow <= -100 ? column.snow - 350 : column.snow);
					dRain[i] = z - (column.rain <= -100 ? column.rain - 200 : column.rain);
					dAcc[i] = z - (column.acc <= -100 ? column.acc - 300 : column.acc);

					const sea = z <= 1 ? 0.55 : 1;

					if (this.layer === "type") {
						const best = mostLikely(chances);
						// coloured only where something falls: the heavier it is, the deeper the colour
						const heavy = Math.min(1, Math.sqrt(column.pr / 8));
						const strength = column.pr < 0.1 ? 0 : (0.4 + 0.55 * heavy) * (z <= 1 ? 0.85 : 1);

						color = mix(land, KIND_COLOR[best.kind], strength);
					} else {
						const value = this.layer === "snow" ? chances.snow : chances.settle;
						const colorRamp = this.layer === "snow" ? SNOW_RAMP : SETTLE_RAMP;

						color =
							value < 0.02 ? land : mix(land, ramp(colorRamp, value), (0.25 + 0.7 * value) * sea);
					}
				} else {
					dSnow[i] = Number.NaN;
					dRain[i] = Number.NaN;
					dAcc[i] = Number.NaN;
				}

				this.colors[i * 3] = color[0];
				this.colors[i * 3 + 1] = color[1];
				this.colors[i * 3 + 2] = color[2];
			}
		}

		const field = (data: Float32Array): Field => ({
			rows,
			cols,
			lat0: GREECE.lat0,
			lon0: GREECE.lon0,
			step: this.step,
			data,
		});

		this.dSnow = field(dSnow);
		this.dRain = field(dRain);
		this.dAcc = field(dAcc);
		this.lineCache = {
			snow: this.lines.snow ? contourLines(this.dSnow, 0) : [],
			rain: this.lines.rain ? contourLines(this.dRain, 0) : [],
			settle: this.lines.settle ? contourLines(this.dAcc, 0) : [],
		};
		// the lines are only wanted when switched on: the key must change with them
		this.preparedKey = `${key}|${this.lines.snow}${this.lines.rain}${this.lines.settle}`;
	}

	setLines(lines: Lines) {
		const changed =
			lines.snow !== this.lines.snow ||
			lines.rain !== this.lines.rain ||
			lines.settle !== this.lines.settle;

		this.lines = lines;

		if (changed) this.preparedKey = "";
	}

	// ---- drawing -------------------------------------------------------------------------------

	/** The height of the terrain in map units (degrees), exaggerated. */
	private units(meters: number) {
		return (meters / 111_000) * this.view.height;
	}

	drawBase(ctx: Ctx) {
		this.prepare();

		const palette = this.dark ? DARK : LIGHT;
		const { width, heightPx } = this.view;

		ctx.fillStyle = palette.bg;
		ctx.fillRect(0, 0, width, heightPx);

		if (!this.dem || this.rows === 0) return;

		const { rows, cols } = this;

		for (let r = 0; r < rows; r += 1) {
			const lat = GREECE.lat0 + r * this.step;

			for (let c = 0; c < cols; c += 1) {
				const i = r * cols + c;
				const z = this.units(this.z[i]);
				const point = project(this.view, lat, GREECE.lon0 + c * this.step, z);

				this.vx[i] = point.x;
				this.vy[i] = point.y;
				this.vd[i] = point.depth;
				this.vz[i] = z;
			}
		}

		const quads: number[] = [];

		for (let r = 0; r < rows - 1; r += 1) {
			for (let c = 0; c < cols - 1; c += 1) quads.push(r * cols + c);
		}

		const depthOf = (i: number) =>
			this.vd[i] + this.vd[i + 1] + this.vd[i + cols] + this.vd[i + cols + 1];

		quads.sort((a, b) => depthOf(a) - depthOf(b));

		ctx.lineWidth = 0.7;
		ctx.lineJoin = "round";

		for (const i of quads) {
			const r = Math.floor(i / cols);
			const lat = GREECE.lat0 + r * this.step;
			const dx = this.step * Math.cos((lat * Math.PI) / 180);
			const dzdx =
				(this.vz[i + 1] + this.vz[i + cols + 1] - this.vz[i] - this.vz[i + cols]) / 2 / dx;
			const dzdy =
				(this.vz[i + cols] + this.vz[i + cols + 1] - this.vz[i] - this.vz[i + 1]) / 2 / this.step;
			const length = Math.hypot(dzdx, dzdy, 1);
			const lit =
				(-dzdx * LIGHT_DIRECTION[0] - dzdy * LIGHT_DIRECTION[1] + LIGHT_DIRECTION[2]) / length;
			const factor = 0.62 + 0.5 * lit;
			const corners = [i, i + 1, i + cols, i + cols + 1];
			let red = 0;
			let green = 0;
			let blue = 0;

			for (const corner of corners) {
				red += this.colors[corner * 3];
				green += this.colors[corner * 3 + 1];
				blue += this.colors[corner * 3 + 2];
			}

			const color = rgb([
				Math.min(255, (red / 4) * factor),
				Math.min(255, (green / 4) * factor),
				Math.min(255, (blue / 4) * factor),
			]);

			ctx.beginPath();
			ctx.moveTo(this.vx[i], this.vy[i]);
			ctx.lineTo(this.vx[i + 1], this.vy[i + 1]);
			ctx.lineTo(this.vx[i + cols + 1], this.vy[i + cols + 1]);
			ctx.lineTo(this.vx[i + cols], this.vy[i + cols]);
			ctx.closePath();
			ctx.fillStyle = color;
			ctx.fill();
			ctx.strokeStyle = color;
			ctx.stroke();
		}

		if (this.lines.borders) this.drawBorders(ctx, palette);

		this.drawLines(ctx, palette);
	}

	private lineToScreen(points: [number, number][], lift: number) {
		return points.map(([lat, lon]) =>
			project(this.view, lat, lon, this.units(this.terrain(lat, lon)) + lift),
		);
	}

	private drawBorders(ctx: Ctx, palette: typeof LIGHT) {
		ctx.lineJoin = "round";
		ctx.lineCap = "round";

		for (const arc of this.borders) {
			let drawing = false;

			ctx.beginPath();

			for (const [lon, lat] of arc) {
				if (lon < GREECE.lon0 || lon > GREECE.lon1 || lat < GREECE.lat0 || lat > GREECE.lat1) {
					drawing = false;
					continue;
				}

				const p = project(this.view, lat, lon, this.units(this.terrain(lat, lon)) + 0.004);

				if (drawing) ctx.lineTo(p.x, p.y);
				else ctx.moveTo(p.x, p.y);

				drawing = true;
			}

			ctx.strokeStyle = palette.borderHalo;
			ctx.lineWidth = 3.2;
			ctx.stroke();
			ctx.strokeStyle = palette.border;
			ctx.lineWidth = 1.4;
			ctx.stroke();
		}
	}

	private drawLines(ctx: Ctx, palette: typeof LIGHT) {
		const draw = (lines: Polyline[], color: string, width: number, dash: number[]) => {
			for (const line of lines) {
				if (line.points.length < 3) continue;

				const screen = this.lineToScreen(line.points, 0.006);

				ctx.beginPath();
				screen.forEach((p, index) => {
					if (index === 0) ctx.moveTo(p.x, p.y);
					else ctx.lineTo(p.x, p.y);
				});

				ctx.setLineDash([]);
				ctx.strokeStyle = palette.lineHalo;
				ctx.lineWidth = width + 2.4;
				ctx.stroke();
				ctx.setLineDash(dash);
				ctx.strokeStyle = color;
				ctx.lineWidth = width;
				ctx.stroke();
			}

			ctx.setLineDash([]);
		};

		if (this.lines.rain) draw(this.lineCache.rain, "#2f9e5b", 1.7, [6, 4]);
		if (this.lines.settle)
			draw(this.lineCache.settle, this.dark ? "#e9d5ff" : "#6d28d9", 1.9, [3, 3]);
		if (this.lines.snow) draw(this.lineCache.snow, palette.snowLine, 3, []);
	}

	// ---- the overlay: places, the chosen point ------------------------------------------------------

	drawOverlay(ctx: Ctx) {
		const palette = this.dark ? DARK : LIGHT;
		const { width, heightPx } = this.view;

		ctx.clearRect(0, 0, width, heightPx);

		if (!this.dem) return;

		ctx.textAlign = "center";
		ctx.textBaseline = "middle";

		if (this.lines.places) {
			for (const place of PLACES) {
				const z = place.kind === "peak" ? (place.height ?? 0) : this.terrain(place.lat, place.lon);
				const p = project(this.view, place.lat, place.lon, this.units(z) + 0.01);

				if (place.kind === "city") {
					ctx.beginPath();
					ctx.arc(p.x, p.y, 3.4, 0, Math.PI * 2);
					ctx.fillStyle = palette.text;
					ctx.fill();
					ctx.lineWidth = 1.5;
					ctx.strokeStyle = palette.halo;
					ctx.stroke();
				} else {
					ctx.beginPath();
					ctx.moveTo(p.x, p.y - 6);
					ctx.lineTo(p.x - 5.5, p.y + 4);
					ctx.lineTo(p.x + 5.5, p.y + 4);
					ctx.closePath();
					ctx.fillStyle = this.dark ? "#f8fafc" : "#7c2d12";
					ctx.fill();
					ctx.lineWidth = 1.3;
					ctx.strokeStyle = palette.halo;
					ctx.stroke();
				}

				ctx.font = '600 11.5px system-ui, -apple-system, "Segoe UI", sans-serif';
				ctx.lineWidth = 3.2;
				ctx.lineJoin = "round";
				ctx.strokeStyle = palette.halo;

				const label = place.kind === "peak" ? `${place.name} ${place.height} m` : place.name;

				ctx.strokeText(label, p.x, p.y - 13);
				ctx.fillStyle = palette.text;
				ctx.fillText(label, p.x, p.y - 13);
			}
		}

		if (this.selected) {
			const { lat, lon } = this.selected;
			const ground = project(this.view, lat, lon, this.units(this.terrain(lat, lon)));
			const top = project(this.view, lat, lon, this.units(this.terrain(lat, lon)) + 0.09);

			ctx.strokeStyle = "#e11d48";
			ctx.lineWidth = 2;
			ctx.beginPath();
			ctx.moveTo(ground.x, ground.y);
			ctx.lineTo(top.x, top.y);
			ctx.stroke();
			ctx.beginPath();
			ctx.arc(top.x, top.y, 6.5, 0, Math.PI * 2);
			ctx.fillStyle = "#e11d48";
			ctx.fill();
			ctx.lineWidth = 2.2;
			ctx.strokeStyle = "#ffffff";
			ctx.stroke();
		}
	}

	/** The place under a point of the screen (the vertex of the terrain closest to it), or null. */
	pick(x: number, y: number): { lat: number; lon: number } | null {
		let best = -1;
		let bestScore = Number.POSITIVE_INFINITY;

		for (let i = 0; i < this.vx.length; i += 1) {
			const dist = Math.hypot(this.vx[i] - x, this.vy[i] - y);

			if (dist > 18) continue;

			// the one nearest the camera wins when several lie under the finger
			const score = dist - this.vd[i] * 2;

			if (score < bestScore) {
				bestScore = score;
				best = i;
			}
		}

		if (best < 0) return null;

		return {
			lat: GREECE.lat0 + Math.floor(best / this.cols) * this.step,
			lon: GREECE.lon0 + (best % this.cols) * this.step,
		};
	}

	// ---- the camera ----------------------------------------------------------------------------------

	rotate(dx: number, dy: number) {
		this.view = {
			...this.view,
			yaw: this.view.yaw + dx * 0.006,
			elevation: Math.min(Math.PI / 2, Math.max(0.3, this.view.elevation + dy * 0.006)),
		};
	}

	zoomBy(factor: number) {
		this.view = { ...this.view, zoom: Math.min(400, Math.max(28, this.view.zoom * factor)) };
	}

	setExaggeration(value: number) {
		this.view = { ...this.view, height: value };
	}

	reset(preset: "3d" | "flat") {
		this.view = {
			...this.view,
			yaw: 0,
			elevation: preset === "flat" ? Math.PI / 2 : 0.9,
			zoom: Math.min(130, Math.max(34, this.view.width / 10.5)),
			centerLat: 38,
			centerLon: 24.5,
		};
	}
}
