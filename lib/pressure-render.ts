import {
	airColor,
	arrowColor,
	blend,
	type Center,
	DRY_COLOR,
	type Field,
	findCenters,
	isobars,
	LAND_COLOR,
	levelOf,
	type Particles,
	type Polyline,
	type PressureData,
	PTYPES,
	pressureColor,
	project,
	rainColor,
	rgb,
	SCALES,
	sample,
	scaleColor,
	surfaceHeight,
	temperatureColor,
	toField,
	upsample,
	type View,
	windColor,
} from "@/lib/pressure-grid";

// Draws the 3D pressure map on two canvases, without any library: a surface whose height is the
// pressure (a bowl for a low, a hill for a high), the coastlines and the isobars on it, the
// centres of the highs and lows, and arrows that move with the wind. The base canvas is drawn
// when the view or the time changes; the overlay (arrows, H and L) every frame.

export type Layers = { wind: boolean; borders: boolean; isobars: boolean; centers: boolean };

type Ctx = CanvasRenderingContext2D;

const LIGHT = {
	bg: "#eaf0f7",
	text: "#1f2937",
	halo: "rgba(255,255,255,0.88)",
	border: "rgba(8,12,24,0.96)",
	borderHalo: "rgba(255,255,255,0.55)",
	grid: "rgba(30,41,59,0.2)",
	isobar: "rgba(20,28,45,0.82)",
	badge: "rgba(255,255,255,0.94)",
};

const DARK = {
	bg: "#0e1621",
	text: "#e5e7eb",
	halo: "rgba(14,22,33,0.88)",
	border: "rgba(255,255,255,0.95)",
	borderHalo: "rgba(0,0,0,0.6)",
	grid: "rgba(226,232,240,0.18)",
	isobar: "rgba(244,247,252,0.88)",
	badge: "rgba(18,28,42,0.94)",
};

// the colours of the highs (blue) and the lows (red), as on the charts of the weather services
export const HIGH_COLOR = "#1d4ed8";
export const LOW_COLOR = "#dc2626";

// seconds of weather for every second of the animation: 20 m/s then moves an arrow about 1.6°/s
const TIME_SCALE = 4500;
const LIGHT_DIRECTION = (() => {
	const v = [-0.45, 0.55, 0.7];
	const length = Math.hypot(v[0], v[1], v[2]);

	return [v[0] / length, v[1] / length, v[2] / length];
})();

type Particle = { lat: number; lon: number; age: number; life: number };

export class PressureScene {
	view: View = {
		yaw: 0,
		elevation: 0.96,
		zoom: 10,
		height: 0.16,
		width: 800,
		heightPx: 560,
		centerLat: 48,
		centerLon: 15,
	};

	layers: Layers = { wind: true, borders: true, isobars: true, centers: true };
	interval: 2 | 4 = 4;
	/** what the surface shows: sea level pressure, or the temperature at 850 hPa */
	variable:
		| "msl"
		| "t850"
		| "z500"
		| "zero"
		| "rain"
		| "dust"
		| "gust"
		| "jet"
		| "waves"
		| "ptype"
		| "sfc"
		| "l850"
		| "l500"
		| "l250" = "msl";

	/** hours of the precipitation sum */
	hours: 3 | 6 = 3;
	/** true while the animation runs: a lighter grid keeps it smooth */
	moving = false;
	pollutant: Particles = "dust";
	private air: Field | null = null;
	private airFrames: Record<Particles, Field[]> | null = null;
	show = { temp: true, wind: true, pressure: true };
	private typeFrames?: Field[][];
	private typeFields: Field[] = [];
	private warmth: Field | null = null;
	private extra: Field | null = null;
	private waveU: Field | null = null;
	private waveV: Field | null = null;
	private temps?: Field[];
	private sea: { g?: Field[]; wave?: Field[]; waveU?: Field[]; waveV?: Field[] } = {};
	private rain: Field | null = null;
	private snow: Field | null = null;
	private rainFrames: Record<"r3" | "s3" | "r6" | "s6", Field[]> | null = null;

	// the strongest type of precipitation in the cell, deeper the heavier it falls
	private typeAt(i: number): [number, number, number] {
		let best = 0;
		let amount = 0;
		this.typeFields.forEach((field, type) => {
			if (field.data[i] > amount) {
				amount = field.data[i];
				best = type;
			}
		});
		if (amount < 0.1) return DRY_COLOR;
		const t = Math.min(1, Math.sqrt(amount / 10));
		const { light, heavy } = PTYPES[best];
		return [0, 1, 2].map((c) => light[c] + (heavy[c] - light[c]) * t) as [number, number, number];
	}

	private windAt(i: number, upper: boolean) {
		if (!this.u || !this.v || !this.fine) return DRY_COLOR;
		const lat = this.fine.lat0 + Math.floor(i / this.fine.cols) * this.fine.step;
		const lon = this.fine.lon0 + (i % this.fine.cols) * this.fine.step;
		return windColor(Math.hypot(sample(this.u, lat, lon), sample(this.v, lat, lon)), upper);
	}

	// which way the land is: painted over the sea map from the country outlines
	land: Field | null = null;
	rings: [number, number][][] = [];
	private drawLand(ctx: Ctx) {
		const z = this.heightOf(0);
		ctx.beginPath();
		for (const ring of this.rings) {
			if (!ring.some(([lon, lat]) => lon > -30 && lon < 60 && lat > 24 && lat < 72)) continue;
			ring.forEach(([lon, lat], i) => {
				const p = project(
					this.view,
					Math.min(72, Math.max(24, lat)),
					Math.min(60, Math.max(-30, lon)),
					z,
				);
				if (i === 0) ctx.moveTo(p.x, p.y);
				else ctx.lineTo(p.x, p.y);
			});
			ctx.closePath();
		}
		ctx.fillStyle = rgb(LAND_COLOR, 1);
		ctx.fill("evenodd");
	}

	// gusts and waves colour the surface by their own quantity
	private painted(i: number): [number, number, number] | null {
		if (this.variable === "ptype") return this.typeAt(i);
		if (this.variable === "gust" && this.extra)
			return scaleColor(this.extra.data[i] * 3.6, SCALES.gust);
		if (this.variable === "waves" && this.extra)
			return scaleColor(this.extra.data[i], SCALES.waves);
		if (this.variable === "zero" && this.fine && !Number.isNaN(this.fine.data[i]))
			return scaleColor(this.fine.data[i], SCALES.zero);
		return null;
	}

	// which way the waves travel: still white chevrons on the sea
	private drawWaves(ctx: Ctx) {
		if (!this.waveU || !this.waveV || !this.land) return;
		ctx.save();
		ctx.lineWidth = 2;
		ctx.lineCap = "round";
		ctx.strokeStyle = "rgba(45, 65, 95, 0.85)";
		for (let lat = 30; lat < 70; lat += 2) {
			for (let lon = -28; lon < 58; lon += 2.5) {
				const u = sample(this.waveU, lat, lon);
				const v = sample(this.waveV, lat, lon);
				const size = Math.hypot(u, v);
				if (size < 0.3 || sample(this.land, lat, lon) > 0.3) continue;
				const z = this.heightOf(0);
				const a = project(this.view, lat, lon, z);
				const b = project(this.view, lat + (v / size) * 0.5, lon + (u / size) * 0.5, z);
				const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
				const x = (b.x - a.x) / d;
				const y = (b.y - a.y) / d;
				ctx.beginPath();
				ctx.moveTo(a.x - x * 4 - y * 5, a.y - y * 4 + x * 5);
				ctx.lineTo(a.x + x * 4, a.y + y * 4);
				ctx.lineTo(a.x - x * 4 + y * 5, a.y - y * 4 - x * 5);
				ctx.stroke();
			}
		}
		ctx.restore();
	}

	private heightOf(value: number) {
		// one degree stands as high as 0.9 hPa
		// 500 hPa heights (dam) are drawn around 552, temperatures around 0
		if (this.variable === "waves") return surfaceHeight(this.view, 1013.25); // the sea stays flat
		const chosen = levelOf(this.variable);
		if (chosen)
			return surfaceHeight(
				this.view,
				this.show.pressure ? 1013.25 + (value - chosen.mid) * chosen.relief : 1013.25,
			);
		const level =
			this.variable === "jet"
				? 1013.25 + (value - 1040) * 0.6
				: this.variable === "zero"
					? 1013.25 + (value - 25) * 1.2
					: this.variable === "t850"
						? 1013.25 + value * 0.9
						: this.variable === "z500"
							? 1013.25 + (value - 552) * 0.9
							: value;
		return surfaceHeight(this.view, level);
	}
	dark = false;
	/** the frame, with a fraction between two frames: 0 is the first */
	t = 0;
	times: number[] = [];
	borders: [number, number][][] = [];

	private frames: { msl: Field[]; p?: Field[]; u: Field[]; v: Field[] } | null = null;
	private fine: Field | null = null;
	private u: Field | null = null;
	private v: Field | null = null;
	private lines: Polyline[] = [];
	centers: Center[] = [];
	private factor = 3;
	private preparedKey = "";
	private particles: Particle[] = [];

	// reused between frames
	private vx = new Float32Array(0);
	private vy = new Float32Array(0);
	private vd = new Float32Array(0);
	private vz = new Float32Array(0);

	get frameCount() {
		return this.frames?.msl.length ?? 0;
	}

	setData(data: PressureData) {
		this.airFrames =
			data.dust && data.pm10 && data.pm25
				? {
						dust: data.dust.map((values: number[]) => toField(data, values)),
						pm10: data.pm10.map((values: number[]) => toField(data, values)),
						pm25: data.pm25.map((values: number[]) => toField(data, values)),
					}
				: null;
		const fields = (list?: number[][]) => list?.map((values: number[]) => toField(data, values));
		this.temps = fields(data.temp);
		this.typeFrames = data.types?.map((list: number[][]) =>
			list.map((values) => toField(data, values)),
		);
		this.sea = {
			g: fields(data.g),
			wave: fields(data.wave),
			waveU: fields(data.waveU),
			waveV: fields(data.waveV),
		};
		this.land = data.land ? upsample(toField(data, data.land), 4) : null;
		this.rainFrames =
			data.r3 && data.s3 && data.r6 && data.s6
				? {
						r3: data.r3.map((values: number[]) => toField(data, values)),
						s3: data.s3.map((values: number[]) => toField(data, values)),
						r6: data.r6.map((values: number[]) => toField(data, values)),
						s6: data.s6.map((values: number[]) => toField(data, values)),
					}
				: null;
		this.frames = {
			msl: data.msl.map((values: number[]) => toField(data, values)),
			p: data.p?.map((values: number[]) => toField(data, values)),
			u: data.u.map((values: number[]) => toField(data, values)),
			v: data.v.map((values: number[]) => toField(data, values)),
		};
		this.times = data.times;
		this.t = Math.min(this.t, Math.max(0, data.times.length - 1));
		this.preparedKey = "";
		this.particles = [];
	}

	setBorders(arcs: [number, number][][]) {
		// only the lines that reach the map
		this.borders = arcs.filter((arc) =>
			arc.some(([lon, lat]) => lon > -32 && lon < 62 && lat > 22 && lat < 74),
		);
	}

	resize(width: number, height: number) {
		this.view = { ...this.view, width, heightPx: height };
		this.factor = width < 700 ? 3 : 4;
		this.preparedKey = "";
	}

	/** The unix time at the current position of the slider. */
	get time(): number {
		const n = this.times.length;

		if (n === 0) return 0;

		const i0 = Math.min(n - 1, Math.floor(this.t));
		const i1 = Math.min(n - 1, i0 + 1);

		return this.times[i0] + (this.times[i1] - this.times[i0]) * (this.t - i0);
	}

	/** The fields for the current time: blended between the two frames around it. */
	prepare() {
		const frames = this.frames;

		if (!frames) return;

		const n = frames.msl.length;
		const t = Math.min(n - 1, Math.max(0, this.t));
		const key = `${t.toFixed(3)}|${this.interval}|${this.moving ? 2 : this.factor}|${this.hours}|${this.pollutant}|${this.show.temp}${this.show.pressure}${this.show.wind}|${this.layers.isobars}`;

		if (key === this.preparedKey) return;

		this.preparedKey = key;

		const i0 = Math.floor(t);
		const i1 = Math.min(n - 1, i0 + 1);
		const f = t - i0;
		const msl = f === 0 ? frames.msl[i0] : blend(frames.msl[i0], frames.msl[i1], f);

		this.u = f === 0 ? frames.u[i0] : blend(frames.u[i0], frames.u[i1], f);
		this.v = f === 0 ? frames.v[i0] : blend(frames.v[i0], frames.v[i1], f);
		const detail = this.moving ? 2 : this.factor;
		this.fine = upsample(msl, detail);
		const at = (list: Field[]) =>
			upsample(f === 0 ? list[i0] : blend(list[i0], list[i1], f), detail);
		this.rain = this.rainFrames ? at(this.rainFrames[`r${this.hours}`]) : null;
		this.air = this.airFrames ? at(this.airFrames[this.pollutant]) : null;
		this.warmth = this.temps ? at(this.temps) : null;
		this.typeFields = this.typeFrames?.map((list) => at(list)) ?? [];
		const main = this.sea.g ?? this.sea.wave;
		this.extra = main ? at(main) : null;
		this.waveU = this.sea.waveU ? at(this.sea.waveU) : null;
		this.waveV = this.sea.waveV ? at(this.sea.waveV) : null;
		this.snow = this.rainFrames ? at(this.rainFrames[`s${this.hours}`]) : null;
		this.lines = this.layers.isobars ? isobars(this.fine, this.interval) : [];
		// highs and lows are always of pressure, also on the temperature map
		const sea = frames.p
			? upsample(f === 0 ? frames.p[i0] : blend(frames.p[i0], frames.p[i1], f), detail)
			: null;
		const pressure =
			this.variable === "msl" ||
			this.variable === "sfc" ||
			this.variable === "rain" ||
			this.variable === "ptype" ||
			this.variable === "dust" ||
			this.variable === "gust"
				? this.fine
				: sea;
		this.centers =
			pressure &&
			(!levelOf(this.variable) || this.show.pressure) &&
			this.variable !== "zero" &&
			this.variable !== "waves"
				? findCenters(pressure)
				: [];
	}

	// the height of the surface at a place, in map units
	private zAt(lat: number, lon: number): number {
		return this.fine ? this.heightOf(sample(this.fine, lat, lon)) : 0;
	}

	/** The pressure (hPa) at a place, or NaN. */
	pressureAt(lat: number, lon: number): number {
		return this.fine ? sample(this.fine, lat, lon) : Number.NaN;
	}

	// ---- the base: surface, lines, labels ---------------------------------------------------

	drawBase(ctx: Ctx) {
		this.prepare();

		const palette = this.dark ? DARK : LIGHT;
		const { width, heightPx } = this.view;

		ctx.fillStyle = palette.bg;
		ctx.fillRect(0, 0, width, heightPx);

		const fine = this.fine;

		if (!fine) return;

		const { rows, cols } = fine;
		const count = rows * cols;

		if (this.vx.length !== count) {
			this.vx = new Float32Array(count);
			this.vy = new Float32Array(count);
			this.vd = new Float32Array(count);
			this.vz = new Float32Array(count);
		}

		for (let r = 0; r < rows; r += 1) {
			const lat = fine.lat0 + r * fine.step;

			for (let c = 0; c < cols; c += 1) {
				const i = r * cols + c;
				const z = this.heightOf(fine.data[i]);
				const point = project(this.view, lat, fine.lon0 + c * fine.step, z);

				this.vx[i] = point.x;
				this.vy[i] = point.y;
				this.vd[i] = point.depth;
				this.vz[i] = z;
			}
		}

		// the quads of the surface, the farthest first
		const quads: number[] = [];

		for (let r = 0; r < rows - 1; r += 1) {
			for (let c = 0; c < cols - 1; c += 1) quads.push(r * cols + c);
		}

		const depthOf = (i: number) =>
			this.vd[i] + this.vd[i + 1] + this.vd[i + cols] + this.vd[i + cols + 1];

		quads.sort((a, b) => depthOf(a) - depthOf(b));

		ctx.lineWidth = 0.6;
		ctx.lineJoin = "round";

		for (const i of quads) {
			const r = Math.floor(i / cols);
			const lat = fine.lat0 + r * fine.step;
			const dx = fine.step * Math.cos((lat * Math.PI) / 180);
			const dzdx =
				((this.vz[i + 1] + this.vz[i + cols + 1] - this.vz[i] - this.vz[i + cols]) / 2 / dx) * 3;
			const dzdy =
				((this.vz[i + cols] + this.vz[i + cols + 1] - this.vz[i] - this.vz[i + 1]) /
					2 /
					fine.step) *
				3;
			const length = Math.hypot(dzdx, dzdy, 1);
			const lit =
				(-dzdx * LIGHT_DIRECTION[0] - dzdy * LIGHT_DIRECTION[1] + LIGHT_DIRECTION[2]) / length;
			const factor = 0.58 + 0.55 * lit;
			const pressure =
				(fine.data[i] + fine.data[i + 1] + fine.data[i + cols] + fine.data[i + cols + 1]) / 4;
			const wet =
				this.variable === "rain" && this.rain && this.snow
					? rainColor(this.rain.data[i], this.snow.data[i])
					: null;
			const hazy =
				this.variable === "dust" && this.air ? airColor(this.air.data[i], this.pollutant) : null;
			const chosen = levelOf(this.variable);
			const tint = !chosen
				? null
				: this.show.temp && this.warmth
					? temperatureColor(this.warmth.data[i] + chosen.shift)
					: this.show.wind
						? this.windAt(i, this.variable !== "sfc")
						: DRY_COLOR;
			const base =
				tint ??
				this.painted(i) ??
				hazy ??
				wet ??
				(this.variable === "t850"
					? temperatureColor(pressure)
					: this.variable === "zero"
						? temperatureColor((pressure - 24) * 1.2)
						: this.variable === "z500"
							? temperatureColor((pressure - 552) * 0.7)
							: pressureColor(pressure));
			const shade: [number, number, number] = Number.isNaN(pressure) ? [150, 155, 160] : base;
			const color = rgb(
				[
					Math.min(255, shade[0] * factor),
					Math.min(255, shade[1] * factor),
					Math.min(255, shade[2] * factor),
				],
				1,
			);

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

		this.drawGraticule(ctx, palette);

		if (this.variable === "waves") {
			this.drawWaves(ctx);
			this.drawLand(ctx);
		}
		if (this.layers.borders) this.drawBorders(ctx, palette);

		if ((!levelOf(this.variable) || this.show.pressure) && this.layers.isobars)
			this.drawIsobars(ctx, palette);
	}

	private drawGraticule(ctx: Ctx, palette: typeof LIGHT) {
		ctx.strokeStyle = palette.grid;
		ctx.lineWidth = 0.8;

		const line = (points: [number, number][]) => {
			ctx.beginPath();

			points.forEach(([lat, lon], index) => {
				const p = project(this.view, lat, lon, this.zAt(lat, lon) + 0.02);

				if (index === 0) ctx.moveTo(p.x, p.y);
				else ctx.lineTo(p.x, p.y);
			});

			ctx.stroke();
		};

		for (let lat = 30; lat <= 70; lat += 10) {
			const points: [number, number][] = [];

			for (let lon = -30; lon <= 60; lon += 3) points.push([lat, lon]);

			line(points);
		}

		for (let lon = -30; lon <= 60; lon += 10) {
			const points: [number, number][] = [];

			for (let lat = 24; lat <= 72; lat += 3) points.push([lat, lon]);

			line(points);
		}
	}

	// The coastlines and borders: a dark line (a light one on the dark theme) over a soft halo, so
	// that they stand out on every colour of the surface.
	private drawBorders(ctx: Ctx, palette: typeof LIGHT) {
		ctx.lineJoin = "round";
		ctx.lineCap = "round";

		for (const arc of this.borders) {
			let drawing = false;

			ctx.beginPath();

			for (const [lon, lat] of arc) {
				if (lon < -30 || lon > 60 || lat < 24 || lat > 72) {
					drawing = false;
					continue;
				}

				const p = project(this.view, lat, lon, this.zAt(lat, lon) + 0.04);

				if (drawing) ctx.lineTo(p.x, p.y);
				else ctx.moveTo(p.x, p.y);

				drawing = true;
			}

			ctx.strokeStyle = palette.borderHalo;
			ctx.lineWidth = 3.6;
			ctx.stroke();
			ctx.strokeStyle = palette.border;
			ctx.lineWidth = 1.7;
			ctx.stroke();
		}
	}

	private drawIsobars(ctx: Ctx, palette: typeof LIGHT) {
		const taken = new Set<number>();
		const spot = (x: number, y: number) => Math.floor(x / 50) * 10_000 + Math.floor(y / 20);
		const labels: { x: number; y: number; text: string }[] = [];

		// the longest lines first: they get the labels
		const lines = [...this.lines].sort((a, b) => b.points.length - a.points.length);

		for (const line of lines) {
			const major = Math.round(line.level) % 20 === 0;

			ctx.strokeStyle = palette.isobar;
			ctx.lineWidth = major ? 1.9 : 1;
			ctx.beginPath();

			const screen: { x: number; y: number }[] = [];

			line.points.forEach(([lat, lon]: [number, number], index: number) => {
				const p = project(this.view, lat, lon, this.heightOf(line.level) + 0.06);

				screen.push(p);

				if (index === 0) ctx.moveTo(p.x, p.y);
				else ctx.lineTo(p.x, p.y);
			});

			ctx.stroke();

			if (screen.length < 10) continue;

			for (let k = 6; k < screen.length - 3; k += 26) {
				const { x, y } = screen[k];

				if (x < 20 || y < 12 || x > this.view.width - 20 || y > this.view.heightPx - 12) continue;

				const key = spot(x, y);

				if (
					taken.has(key) ||
					taken.has(key + 1) ||
					taken.has(key - 1) ||
					taken.has(key + 10_000) ||
					taken.has(key - 10_000)
				) {
					continue;
				}

				taken.add(key);
				const value = Math.round(line.level);
				const text =
					this.variable === "zero"
						? `${value * 100}m`
						: this.variable === "t850"
							? `${value}°C`
							: String(value);

				labels.push({ x, y, text });
			}
		}

		ctx.font = '700 12px system-ui, -apple-system, "Segoe UI", sans-serif';
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.lineWidth = 4;
		ctx.lineJoin = "round";

		for (const label of labels) {
			ctx.strokeStyle = palette.halo;
			ctx.strokeText(label.text, label.x, label.y);
			ctx.fillStyle = palette.text;
			ctx.fillText(label.text, label.x, label.y);
		}
	}

	// ---- the overlay: highs and lows, wind arrows -------------------------------------------

	drawOverlay(ctx: Ctx, dt: number) {
		const { width, heightPx } = this.view;

		ctx.clearRect(0, 0, width, heightPx);

		if (!this.fine) return;

		if (
			this.layers.wind &&
			this.variable !== "dust" &&
			this.variable !== "rain" &&
			this.variable !== "ptype" &&
			(!levelOf(this.variable) || this.show.wind) &&
			this.variable !== "zero"
		)
			this.drawWind(ctx, dt);
		if (this.layers.centers) this.drawCenters(ctx);
	}

	private drawCenters(ctx: Ctx) {
		const palette = this.dark ? DARK : LIGHT;

		ctx.textAlign = "center";
		ctx.textBaseline = "middle";

		for (const center of this.centers) {
			const color = center.kind === "H" ? HIGH_COLOR : LOW_COLOR;
			const z = this.heightOf(sample(this.fine as Field, center.lat, center.lon));
			const ground = project(this.view, center.lat, center.lon, z);
			const top = project(this.view, center.lat, center.lon, z + 5);

			ctx.strokeStyle = color;
			ctx.lineWidth = 1.5;
			ctx.beginPath();
			ctx.moveTo(ground.x, ground.y);
			ctx.lineTo(top.x, top.y);
			ctx.stroke();

			ctx.beginPath();
			ctx.arc(top.x, top.y, 15, 0, Math.PI * 2);
			ctx.fillStyle = palette.badge;
			ctx.fill();
			ctx.lineWidth = 2.6;
			ctx.stroke();

			ctx.fillStyle = color;
			ctx.font = '800 17px system-ui, -apple-system, "Segoe UI", sans-serif';
			ctx.fillText(center.kind, top.x, top.y + 0.5);

			ctx.font = '700 12px system-ui, -apple-system, "Segoe UI", sans-serif';
			ctx.lineWidth = 3;
			ctx.strokeStyle = palette.halo;
			ctx.strokeText(
				String(Math.round(center.pressure) * (this.variable === "zero" ? 100 : 1)),
				top.x,
				top.y + 26,
			);
			ctx.fillStyle = color;
			ctx.fillText(
				String(Math.round(center.pressure) * (this.variable === "zero" ? 100 : 1)),
				top.x,
				top.y + 26,
			);
		}
	}

	private spawn(particle: Particle) {
		particle.lat = 28 + Math.random() * 42;
		particle.lon = -28 + Math.random() * 86;
		particle.age = 0;
		particle.life = 1.8 + Math.random() * 2.2;
	}

	private drawWind(ctx: Ctx, dt: number) {
		const { u, v } = this;

		if (!u || !v) return;

		const wanted = Math.round(
			Math.min(480, Math.max(160, (this.view.width * this.view.heightPx) / 2600)),
		);

		while (this.particles.length < wanted) {
			const particle = { lat: 0, lon: 0, age: 0, life: 1 };

			this.spawn(particle);
			// not all at the same age, or they would all vanish at once
			particle.age = Math.random() * particle.life;
			this.particles.push(particle);
		}

		this.particles.length = wanted;

		const lengthScale = Math.min(1.7, Math.max(0.75, this.view.zoom / 9));

		ctx.lineCap = "round";
		ctx.lineJoin = "round";

		for (const particle of this.particles) {
			const uu = sample(u, particle.lat, particle.lon);
			const vv = sample(v, particle.lat, particle.lon);
			const speed = Math.hypot(uu, vv);
			const cosLat = Math.max(0.2, Math.cos((particle.lat * Math.PI) / 180));

			particle.lon += (uu * TIME_SCALE * dt) / (111_320 * cosLat);
			particle.lat += (vv * TIME_SCALE * dt) / 111_320;
			particle.age += dt;

			if (
				particle.age > particle.life ||
				particle.lat < 26 ||
				particle.lat > 72 ||
				particle.lon < -30 ||
				particle.lon > 60 ||
				Number.isNaN(speed)
			) {
				this.spawn(particle);
				continue;
			}

			if (speed < 0.8) continue;

			const z = this.zAt(particle.lat, particle.lon) + 0.35;
			const here = project(this.view, particle.lat, particle.lon, z);
			// where the wind leads, to get the direction on the screen
			const ahead = project(
				this.view,
				particle.lat + (vv / speed) * 0.6,
				particle.lon + ((uu / speed) * 0.6) / cosLat,
				z,
			);
			const dx = ahead.x - here.x;
			const dy = ahead.y - here.y;
			const norm = Math.hypot(dx, dy) || 1;
			const ux = dx / norm;
			const uy = dy / norm;
			const upper = !["msl", "sfc", "rain", "gust", "waves"].includes(this.variable);
			const length = Math.min(17, 7 + speed * (upper ? 0.15 : 0.4)) * lengthScale;
			const alpha =
				Math.min(1, Math.min(particle.age, particle.life - particle.age) / 0.35) * 0.95;
			const tailX = here.x - ux * length * 0.5;
			const tailY = here.y - uy * length * 0.5;
			const tipX = here.x + ux * length * 0.5;
			const tipY = here.y + uy * length * 0.5;
			const head = 4.5 * lengthScale;
			const baseX = tipX - ux * head;
			const baseY = tipY - uy * head;
			// plain white arrows; only the wave map colours them, because there the surface is not wind
			const color =
				this.variable === "waves"
					? rgb(arrowColor(speed, upper), alpha)
					: rgb([255, 255, 255], alpha);
			ctx.strokeStyle = `rgba(45, 60, 80, ${alpha * 0.75})`;
			ctx.lineWidth = 3.2;
			ctx.beginPath();
			ctx.moveTo(tailX, tailY);
			ctx.lineTo(tipX, tipY);
			ctx.lineTo(baseX - uy * head * 0.45, baseY + ux * head * 0.45);
			ctx.moveTo(tipX, tipY);
			ctx.lineTo(baseX + uy * head * 0.45, baseY - ux * head * 0.45);
			ctx.stroke();

			ctx.strokeStyle = color;
			ctx.lineWidth = 1.6;
			ctx.beginPath();
			ctx.moveTo(tailX, tailY);
			ctx.lineTo(baseX, baseY);
			ctx.stroke();

			ctx.fillStyle = color;
			ctx.beginPath();
			ctx.moveTo(tipX, tipY);
			ctx.lineTo(baseX - uy * head * 0.45, baseY + ux * head * 0.45);
			ctx.lineTo(baseX + uy * head * 0.45, baseY - ux * head * 0.45);
			ctx.closePath();
			ctx.fill();
		}
	}

	// ---- moving the camera ------------------------------------------------------------------

	rotate(dx: number, dy: number) {
		this.view = {
			...this.view,
			yaw: this.view.yaw + dx * 0.006,
			elevation: Math.min(Math.PI / 2, Math.max(0.3, this.view.elevation + dy * 0.006)),
		};
	}

	zoomBy(factor: number) {
		this.view = { ...this.view, zoom: Math.min(30, Math.max(3.5, this.view.zoom * factor)) };
	}

	setHeight(exaggeration: number) {
		this.view = { ...this.view, height: 0.16 * exaggeration };
	}

	reset(preset: "3d" | "flat") {
		this.view = {
			...this.view,
			yaw: 0,
			elevation: preset === "flat" ? Math.PI / 2 : 0.96,
			zoom: Math.min(16, Math.max(5, this.view.width / 70)),
		};
	}
}
