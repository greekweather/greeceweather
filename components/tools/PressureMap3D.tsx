"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
	AIR_COLORS,
	AIR_LEVELS,
	arrowColor,
	type Center,
	formatFrame,
	LEVELS,
	levelOf,
	type Particles,
	type PressureData,
	PTYPES,
	RAIN_COLORS,
	RAIN_LEVELS,
	SCALES,
	SNOW_COLORS,
	SNOW_LEVELS,
	TEMP_BANDS,
	temperatureColor,
	topoArcs,
	topoRings,
	UPPER_WIND_STOPS,
	WIND_STOPS,
} from "@/lib/pressure-grid";
import { HIGH_COLOR, type Layers, LOW_COLOR, PressureScene } from "@/lib/pressure-render";

const REFRESH_MS = 30 * 60 * 1000;
const SECONDS_PER_FRAME = 1.3;

// where a moment in time sits among the frames (as a position between two of them)
function positionOf(times: number[], unix: number): number {
	if (times.length === 0 || unix <= times[0]) return 0;

	for (let i = 1; i < times.length; i += 1) {
		if (unix <= times[i]) return i - 1 + (unix - times[i - 1]) / (times[i] - times[i - 1]);
	}

	return times.length - 1;
}

const degrees = (value: number, positive: string, negative: string) =>
	`${Math.abs(Math.round(value))}°${value >= 0 ? positive : negative}`;

// one continuous bar; long scales label every second value so that the numbers do not collide
function Legend({
	title,
	levels,
	colors,
}: {
	title: string;
	levels: readonly number[];
	colors: readonly (readonly number[])[];
}) {
	const every = levels.length > 9 && levels.length % 2 === 1 ? 2 : 1; // keeps both ends

	return (
		<div className="pmap-legend">
			<h3>{title}</h3>
			<div
				className="pmap-bar-colors"
				style={{
					background: `linear-gradient(90deg, ${colors.map((color) => `rgb(${color.join(",")})`).join(",")})`,
				}}
			/>
			<div className="pmap-bar-scale">
				{levels
					.filter((_, i) => i % every === 0)
					.map((level) => (
						<span key={level}>{level}</span>
					))}
			</div>
		</div>
	);
}

// indicative daily-mean ranges in ug/m3 (first two limits around the WHO guideline and twice it)
const HEALTH_LIMITS = { dust: [50, 150, 300], pm10: [45, 100, 200], pm25: [15, 35, 55] };
const HEALTH = [
	["#3a9d5d", "Φυσιολογικά: καμία ιδιαίτερη προφύλαξη"],
	["#e8c22e", "Ευπαθείς ομάδες: λιγότερη έντονη άσκηση έξω"],
	["#ee8a2b", "Προφυλάξεις για όλους: περιόρισε την έκθεση, μάσκα FFP2"],
	["#d63b34", "Μείνε μέσα, με κλειστά παράθυρα"],
];

function Health({ kind }: { kind: keyof typeof HEALTH_LIMITS }) {
	const limits = HEALTH_LIMITS[kind];

	return (
		<div className="pmap-legend">
			<h3>Επίπτωση στην υγεία (µg/m³)</h3>
			<ul className="health-scale">
				{HEALTH.map(([color, text], i) => (
					<li key={color} style={{ borderColor: color }}>
						<b>
							{i === 0
								? `0–${limits[0]}`
								: i === 3
									? `${limits[2]}+`
									: `${limits[i - 1]}–${limits[i]}`}
						</b>{" "}
						{text}
					</li>
				))}
			</ul>
		</div>
	);
}

export function PressureMap3D({
	variable = "msl",
	show = { temp: true, wind: true, pressure: true },
}: {
	show?: { temp: boolean; wind: boolean; pressure: boolean };
	variable?:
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
		| "l250";
}) {
	const t850 = variable === "t850";
	const z500 = variable === "z500";
	const zero = variable === "zero";
	const rain = variable === "rain";
	const dust = variable === "dust";
	// nothing gives these maps a relief, so there is no 3D to choose
	const flat = variable === "waves" || (variable in LEVELS && !show.pressure);
	const chosen = levelOf(variable);
	const own =
		variable === "gust" || variable === "waves" || variable === "zero" ? SCALES[variable] : null;
	const windStops = ["msl", "sfc", "rain", "gust", "waves"].includes(variable)
		? WIND_STOPS
		: UPPER_WIND_STOPS;
	const [particles, setParticles] = useState<Particles>("dust");
	const [hours, setHours] = useState<3 | 6>(3);
	const unit = t850 ? "°C" : z500 ? "dam" : zero ? "×100 m" : "hPa";
	const sceneRef = useRef<PressureScene | null>(null);

	if (!sceneRef.current) sceneRef.current = new PressureScene();

	const scene = sceneRef.current;
	const wrapRef = useRef<HTMLDivElement>(null);
	const baseRef = useRef<HTMLCanvasElement>(null);
	const overlayRef = useRef<HTMLCanvasElement>(null);
	const dirty = useRef(true);
	const playingRef = useRef(false);
	const pointers = useRef(new Map<number, { x: number; y: number }>());
	const loadedAt = useRef(0);

	const [data, setData] = useState<PressureData | null>(null);
	const [error, setError] = useState("");
	const [position, setPosition] = useState(0);
	const [playing, setPlaying] = useState(false);
	const [interval, setIsobarInterval] = useState<2 | 4>(4);
	const [layers, setLayers] = useState<Layers>({
		wind: true,
		borders: true,
		isobars: true,
		centers: true,
	});
	const [exaggeration, setExaggeration] = useState(1.5);
	const [centers, setCenters] = useState<Center[]>([]);

	const redraw = useCallback(() => {
		dirty.current = true;
	}, []);

	// ---- the data -------------------------------------------------------------------------
	// the choices of the combined map
	useEffect(() => {
		scene.show = { temp: show.temp, wind: show.wind, pressure: show.pressure };
		if (variable in LEVELS || variable === "waves") scene.reset(flat ? "flat" : "3d");
		redraw();
	}, [scene, redraw, variable, flat, show.temp, show.wind, show.pressure]);

	const load = useCallback(
		async (first: boolean) => {
			try {
				const response = await fetch(`/api/weather/pressure?var=${variable}`);

				if (!response.ok) throw new Error(String(response.status));

				const next = (await response.json()) as PressureData;
				const keep = first ? null : scene.time;

				scene.variable = variable;
				if (first && variable === "waves") scene.layers.isobars = false;
				scene.setData(next);
				scene.t = positionOf(next.times, keep ?? Date.now() / 1000);
				loadedAt.current = Date.now();
				setData(next);
				setError("");
				setPosition(scene.t);
				redraw();
			} catch {
				// a refresh that fails leaves the map that is already there
				if (first)
					setError("Δεν ήταν δυνατή η φόρτωση των δεδομένων πίεσης. Δοκίμασε ξανά σε λίγο.");
			}
		},
		[scene, redraw, variable],
	);

	useEffect(() => {
		void load(true);

		const timer = window.setInterval(() => {
			if (!document.hidden) void load(false);
		}, REFRESH_MS);

		const onVisible = () => {
			if (!document.hidden && Date.now() - loadedAt.current > REFRESH_MS) void load(false);
		};

		document.addEventListener("visibilitychange", onVisible);

		return () => {
			window.clearInterval(timer);
			document.removeEventListener("visibilitychange", onVisible);
		};
	}, [load]);

	useEffect(() => {
		let cancelled = false;

		fetch(variable === "waves" ? "/api/weather/borders?detail=50" : "/api/weather/borders")
			.then((response) => (response.ok ? response.json() : null))
			.then((topo) => {
				if (cancelled || !topo?.arcs) return;

				scene.setBorders(topoArcs(topo));
				scene.rings = variable === "waves" ? topoRings(topo) : [];
				redraw();
			})
			.catch(() => {});

		return () => {
			cancelled = true;
		};
	}, [scene, redraw, variable]);

	// ---- size, theme, drawing --------------------------------------------------------------
	useEffect(() => {
		const wrap = wrapRef.current;
		const base = baseRef.current;
		const overlay = overlayRef.current;

		if (!wrap || !base || !overlay) return;

		const baseCtx = base.getContext("2d");
		const overlayCtx = overlay.getContext("2d");

		if (!baseCtx || !overlayCtx) return;

		let first = true;

		const resize = () => {
			const width = Math.max(280, Math.round(wrap.clientWidth));
			const height = Math.round(
				Math.min(700, Math.max(380, width < 700 ? width * 1.05 : width * 0.62)),
			);
			// the screen's own resolution (phones use 3x), limited only for very large canvases
			const ratio = Math.min(
				3,
				window.devicePixelRatio || 1,
				Math.sqrt(6_000_000 / (width * height)),
			);

			for (const canvas of [base, overlay]) {
				canvas.width = Math.round(width * ratio);
				canvas.height = Math.round(height * ratio);
				canvas.style.width = `${width}px`;
				canvas.style.height = `${height}px`;
			}

			baseCtx.setTransform(ratio, 0, 0, ratio, 0, 0);
			overlayCtx.setTransform(ratio, 0, 0, ratio, 0, 0);
			scene.resize(width, height);

			if (first) {
				scene.reset(flat ? "flat" : "3d");
				first = false;
			}

			redraw();
		};

		const theme = () => {
			scene.dark = document.documentElement.dataset.theme === "dark";
			redraw();
		};

		const observer = new ResizeObserver(resize);

		observer.observe(wrap);
		resize();
		theme();

		const themeObserver = new MutationObserver(theme);

		themeObserver.observe(document.documentElement, {
			attributes: true,
			attributeFilter: ["data-theme"],
		});

		// the wheel zooms the map instead of scrolling the page
		const onWheel = (event: WheelEvent) => {
			event.preventDefault();
			scene.zoomBy(Math.exp(-event.deltaY * 0.0012));
			redraw();
		};

		overlay.addEventListener("wheel", onWheel, { passive: false });

		let frame = 0;
		let last = performance.now();
		let lastBase = 0;
		let lastUi = 0;

		const loop = (now: number) => {
			frame = requestAnimationFrame(loop);

			if (document.hidden) {
				last = now;

				return;
			}

			const dt = Math.min(0.05, (now - last) / 1000);

			last = now;

			if (playingRef.current && scene.frameCount > 1) {
				scene.t += dt / SECONDS_PER_FRAME;

				if (scene.t > scene.frameCount - 1) scene.t = 0;

				dirty.current = true;
			}

			if (scene.moving !== playingRef.current) {
				scene.moving = playingRef.current;
				dirty.current = true;

				const width = Number.parseFloat(base.style.width);
				const height = Number.parseFloat(base.style.height);
				const full = Math.min(
					3,
					window.devicePixelRatio || 1,
					Math.sqrt(6_000_000 / (width * height)),
				);
				const ratio = scene.moving ? Math.min(2, full) : full;

				base.width = Math.round(width * ratio);
				base.height = Math.round(height * ratio);
				baseCtx.setTransform(ratio, 0, 0, ratio, 0, 0);
			}

			if (dirty.current && (!playingRef.current || now - lastBase > 100)) {
				scene.drawBase(baseCtx);
				lastBase = now;
				dirty.current = false;
			}

			scene.drawOverlay(overlayCtx, dt);

			// the slider and the list of centres follow a few times a second, not every frame
			if (now - lastUi > 200) {
				lastUi = now;
				setPosition(scene.t);
				setCenters((current) => {
					const next = scene.centers;
					const same =
						current.length === next.length &&
						current.every(
							(c, i) =>
								c.kind === next[i].kind && Math.round(c.pressure) === Math.round(next[i].pressure),
						);

					return same ? current : [...next];
				});
			}
		};

		frame = requestAnimationFrame(loop);

		return () => {
			cancelAnimationFrame(frame);
			observer.disconnect();
			themeObserver.disconnect();
			overlay.removeEventListener("wheel", onWheel);
		};
	}, [scene, redraw, flat]);

	useEffect(() => {
		playingRef.current = playing;
	}, [playing]);

	useEffect(() => {
		scene.layers = layers;
		redraw();
	}, [layers, scene, redraw]);

	useEffect(() => {
		scene.interval = interval;
		redraw();
	}, [interval, scene, redraw]);

	useEffect(() => {
		scene.setHeight(exaggeration);
		redraw();
	}, [exaggeration, scene, redraw]);

	// ---- touching the map ------------------------------------------------------------------
	const onPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
		event.currentTarget.setPointerCapture(event.pointerId);
		pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
	};

	const onPointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
		const map = pointers.current;
		const before = map.get(event.pointerId);

		if (!before) return;

		const after = { x: event.clientX, y: event.clientY };

		if (map.size === 1) {
			scene.rotate(after.x - before.x, after.y - before.y);
		} else if (map.size === 2) {
			const other = [...map.entries()].find(([id]) => id !== event.pointerId)?.[1];

			if (other) {
				const was = Math.hypot(before.x - other.x, before.y - other.y);
				const now = Math.hypot(after.x - other.x, after.y - other.y);

				if (was > 10) scene.zoomBy(now / was);
			}
		}

		map.set(event.pointerId, after);
		redraw();
	};

	const onPointerEnd = (event: React.PointerEvent<HTMLCanvasElement>) => {
		pointers.current.delete(event.pointerId);
	};

	const frames = data?.times.length ?? 0;
	const lows = centers
		.filter((center) => center.kind === "L")
		.sort((a, b) => a.pressure - b.pressure)
		.slice(0, 4);
	const highs = centers
		.filter((center) => center.kind === "H")
		.sort((a, b) => b.pressure - a.pressure)
		.slice(0, 4);
	const clock = data ? formatFrame(scene.time) : "";
	const hoursAhead = data ? Math.max(0, Math.round((scene.time - Date.now() / 1000) / 3600)) : 0;

	return (
		<div className="pmap">
			<div className="pmap-stage" ref={wrapRef}>
				<canvas ref={baseRef} className="pmap-canvas" aria-hidden="true" tabIndex={-1} />
				<canvas
					ref={overlayRef}
					className="pmap-canvas pmap-top"
					role="img"
					aria-label="Τρισδιάστατος χάρτης πίεσης στην Ευρώπη και τον Ατλαντικό: σύρε για να γυρίσεις τον χάρτη, τσίμπημα ή ροδέλα για μεγέθυνση"
					onPointerDown={onPointerDown}
					onPointerMove={onPointerMove}
					onPointerUp={onPointerEnd}
					onPointerCancel={onPointerEnd}
				/>

				{!data && !error && <p className="pmap-status">Φόρτωση δεδομένων πίεσης…</p>}

				{error && (
					<div className="pmap-status" role="alert">
						<p>{error}</p>
						<button type="button" className="button" onClick={() => void load(true)}>
							Δοκίμασε ξανά
						</button>
					</div>
				)}
			</div>

			{data && (
				<>
					<div className="pmap-bar">
						<button
							type="button"
							className="button"
							onClick={() => setPlaying((current) => !current)}
							aria-pressed={playing}
						>
							{playing ? "⏸ Παύση" : "▶ Αναπαραγωγή"}
						</button>

						<input
							type="range"
							min={0}
							max={Math.max(0, frames - 1)}
							step={0.05}
							value={position}
							aria-label="Ώρα της πρόγνωσης"
							onChange={(event) => {
								scene.t = Number(event.target.value);
								setPosition(scene.t);
								setPlaying(false);
								redraw();
							}}
						/>

						<p className="pmap-clock" aria-live="off">
							<strong>{clock}</strong>
							<span>{hoursAhead === 0 ? "τώρα" : `σε ${hoursAhead} ώρες`}</span>
						</p>
					</div>

					<div className="pmap-controls">
						<fieldset>
							<legend>{t850 ? "Ισόθερμες" : z500 || zero ? "Ισοϋψείς" : "Ισοβαρείς"}</legend>
							<div className="pmap-segment">
								{([2, 4] as const).map((value) => (
									<button
										key={value}
										type="button"
										className={interval === value ? "active" : ""}
										onClick={() => setIsobarInterval(value)}
										aria-pressed={interval === value}
									>
										ανά {value} {unit}
									</button>
								))}
							</div>
						</fieldset>

						{!flat && (
							<fieldset>
								<legend>Προβολή</legend>
								<div className="pmap-segment">
									<button
										type="button"
										onClick={() => {
											scene.reset("3d");
											redraw();
										}}
									>
										3D
									</button>
									<button
										type="button"
										onClick={() => {
											scene.reset("flat");
											redraw();
										}}
									>
										Από πάνω
									</button>
								</div>
							</fieldset>
						)}

						{!flat && (
							<fieldset>
								<legend>Ύψος ανάγλυφου</legend>
								<input
									type="range"
									min={0.3}
									max={3}
									step={0.1}
									value={exaggeration}
									aria-label="Ύψος του ανάγλυφου"
									onChange={(event) => setExaggeration(Number(event.target.value))}
								/>
							</fieldset>
						)}

						<fieldset className="pmap-layers">
							<legend>Στοιχεία</legend>
							{(
								[
									["wind", "Άνεμος (βέλη)"],
									["isobars", t850 ? "Ισόθερμες" : z500 || zero ? "Ισοϋψείς" : "Ισοβαρείς"],
									["centers", "Υψηλές (H) και χαμηλές (L)"],
									["borders", "Ακτές και σύνορα"],
								] as [keyof Layers, string][]
							)
								.filter(([key]) => !zero || (key !== "wind" && key !== "centers"))
								.filter(([key]) => !chosen || key === "borders")
								.filter(([key]) => !(dust || rain || variable === "ptype") || key !== "wind")
								.filter(
									([key]) => variable !== "waves" || (key !== "isobars" && key !== "centers"),
								)
								.map(([key, label]) => (
									<label key={key}>
										<input
											type="checkbox"
											checked={layers[key]}
											onChange={(event) => setLayers({ ...layers, [key]: event.target.checked })}
										/>
										<span>{label}</span>
									</label>
								))}
						</fieldset>
					</div>

					{dust && (
						<div className="pmap-rain">
							{(
								[
									["dust", "Σκόνη"],
									["pm10", "PM10"],
									["pm25", "PM2.5"],
								] as const
							).map(([key, label]) => (
								<button
									type="button"
									key={key}
									className={particles === key ? "button" : "button secondary"}
									aria-pressed={particles === key}
									onClick={() => {
										setParticles(key);
										scene.pollutant = key;
										redraw();
									}}
								>
									{label}
								</button>
							))}
						</div>
					)}

					{rain && (
						<div className="pmap-rain">
							{([3, 6] as const).map((span) => (
								<button
									type="button"
									key={span}
									className={hours === span ? "button" : "button secondary"}
									aria-pressed={hours === span}
									onClick={() => {
										setHours(span);
										scene.hours = span;
										redraw();
									}}
								>
									Ανά {span} ώρες
								</button>
							))}
						</div>
					)}

					<div className="pmap-legends">
						{variable === "ptype" && (
							<div className="pmap-legend">
								<h3>Είδος και ένταση (mm/h)</h3>
								{PTYPES.map((type) => (
									<div key={type.label}>
										<span>{type.label}</span>
										<div
											className="pmap-bar-colors"
											style={{
												background: `linear-gradient(90deg, rgb(${type.light.join(",")}), rgb(${type.heavy.join(",")}))`,
											}}
										/>
									</div>
								))}
								<div className="pmap-bar-scale">
									<span>0.1</span>
									<span>2.5</span>
									<span>10+</span>
								</div>
							</div>
						)}
						{own && (
							<Legend
								title={`${own.title} (${own.unit})`}
								levels={own.levels.map((level) => (zero ? level * 100 : level))}
								colors={own.colors}
							/>
						)}
						{dust && (
							<>
								<Legend
									title={`${particles === "dust" ? "Σκόνη" : particles === "pm10" ? "PM10" : "PM2.5"} (µg/m³)`}
									levels={AIR_LEVELS[particles]}
									colors={AIR_COLORS}
								/>
								<Health kind={particles} />
							</>
						)}
						{rain && (
							<>
								<Legend
									title={`Βροχή ανά ${hours} ώρες (mm)`}
									levels={RAIN_LEVELS}
									colors={RAIN_COLORS}
								/>
								<Legend
									title={`Χιόνι ανά ${hours} ώρες (cm)`}
									levels={SNOW_LEVELS}
									colors={SNOW_COLORS}
								/>
							</>
						)}
						{chosen && show.temp && (
							<Legend
								title="Θερμοκρασία (°C)"
								levels={TEMP_BANDS.map((band) => band - chosen.shift)}
								colors={TEMP_BANDS.map((band) => temperatureColor(band))}
							/>
						)}
						{(variable === "waves" || (chosen && show.wind)) && (
							<Legend
								title={chosen ? "Ταχύτητα ανέμου (km/h)" : "Βέλη ανέμου (km/h)"}
								levels={windStops.map(([speed]) => Math.round(speed * 3.6))}
								colors={windStops.map(([speed, color]) =>
									chosen && !show.temp ? color : arrowColor(speed, windStops === UPPER_WIND_STOPS),
								)}
							/>
						)}
						{!zero && variable !== "waves" && (!chosen || show.pressure) && (
							<div className="pmap-legend">
								<h3>{chosen ? chosen.lines : "Ισοβαρείς (hPa)"}</h3>
								<p className="pmap-marks">
									<span style={{ color: HIGH_COLOR }}>
										<b>H</b> υψηλή πίεση
									</span>
									<span style={{ color: LOW_COLOR }}>
										<b>L</b> χαμηλή πίεση
									</span>
								</p>
							</div>
						)}
					</div>

					{(lows.length > 0 || highs.length > 0) && (
						<div className="pmap-summary">
							<h3>Κέντρα πίεσης αυτή την ώρα</h3>
							<ul>
								{[...lows, ...highs].map((center) => (
									<li
										key={`${center.kind}-${center.lat}-${center.lon}`}
										style={{ color: center.kind === "H" ? HIGH_COLOR : LOW_COLOR }}
									>
										<b>{center.kind}</b>{" "}
										{zero
											? `${Math.round(center.pressure) * 100} m`
											: `${Math.round(center.pressure)} hPa`}
										<span>
											{degrees(center.lat, "Β", "Ν")} {degrees(center.lon, "Α", "Δ")}
										</span>
									</li>
								))}
							</ul>
						</div>
					)}

					<p className="pmap-source">
						Δεδομένα:{" "}
						<a href="https://open-meteo.com/" rel="noopener noreferrer" target="_blank">
							Open-Meteo.com
						</a>{" "}
						(μοντέλο ECMWF IFS 0,25°, άδεια CC BY 4.0), ανανέωση κάθε 3 ώρες. Ακτές και σύνορα:
						Natural Earth. Τελευταία φόρτωση δεδομένων:{" "}
						{formatFrame(new Date(data.updated).getTime() / 1000)}.
					</p>
				</>
			)}
		</div>
	);
}
