"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
	AIR_COLORS,
	AIR_LEVELS,
	type Center,
	formatFrame,
	levelOf,
	type Particles,
	type PressureData,
	pressureColor,
	RAIN_COLORS,
	RAIN_LEVELS,
	rgb,
	SCALES,
	SNOW_COLORS,
	SNOW_LEVELS,
	temperatureColor,
	topoArcs,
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
	const chosen = levelOf(variable);
	const own =
		variable === "gust" || variable === "jet" || variable === "waves" ? SCALES[variable] : null;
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
		redraw();
	}, [scene, redraw, show.temp, show.wind, show.pressure]);

	const load = useCallback(
		async (first: boolean) => {
			try {
				const response = await fetch(`/api/weather/pressure?var=${variable}`);

				if (!response.ok) throw new Error(String(response.status));

				const next = (await response.json()) as PressureData;
				const keep = first ? null : scene.time;

				scene.variable = variable;
				if (first && variable === "waves") {
					scene.layers.isobars = false;
					scene.reset("3d");
				}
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
				scene.reset("3d");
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
	}, [scene, redraw]);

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
						{chosen && show.temp && (
							<div className="pmap-legend">
								<h3>Θερμοκρασία (°C)</h3>
								<ul>
									{[-30, -22, -14, -6, -2, 2, 6, 14, 22, 30].map((stop) => (
										<li key={stop}>
											<i style={{ background: rgb(temperatureColor(stop)) }} />
											<span>{stop - chosen.shift}°</span>
										</li>
									))}
								</ul>
							</div>
						)}
						{chosen && show.wind && (
							<div className="pmap-legend">
								<h3>Άνεμος (km/h)</h3>
								<ul>
									{(variable === "sfc" ? WIND_STOPS : UPPER_WIND_STOPS).map(([speed, color]) => (
										<li key={speed}>
											<i style={{ background: rgb(color) }} />
											<span>{Math.round(speed * 3.6)}</span>
										</li>
									))}
								</ul>
							</div>
						)}
						{chosen && show.pressure && (
							<div className="pmap-legend">
								<h3>{chosen.lines}</h3>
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
						{own && (
							<div className="pmap-legend">
								<h3>
									{own.title} ({own.unit})
								</h3>
								<ul>
									{own.levels.map((level, i) => (
										<li key={level}>
											<i style={{ background: rgb(own.colors[i]) }} />
											<span>
												{i === own.levels.length - 1
													? `${level}+`
													: `${level}–${own.levels[i + 1]}`}
											</span>
										</li>
									))}
								</ul>
							</div>
						)}
						{dust && (
							<div className="pmap-legend">
								<h3>
									{particles === "dust" ? "Σκόνη" : particles === "pm10" ? "PM10" : "PM2.5"}{" "}
									(µg/m³)
								</h3>
								<ul>
									{AIR_LEVELS[particles].map((level, i) => (
										<li key={level}>
											<i style={{ background: rgb(AIR_COLORS[i]) }} />
											<span>
												{i === AIR_COLORS.length - 1
													? `${level}+`
													: `${level}–${AIR_LEVELS[particles][i + 1]}`}
											</span>
										</li>
									))}
								</ul>
							</div>
						)}
						{rain &&
							(
								[
									["Βροχή", "mm", RAIN_LEVELS, RAIN_COLORS],
									["Χιόνι", "cm", SNOW_LEVELS, SNOW_COLORS],
								] as const
							).map(([name, unit, levels, colors]) => (
								<div className="pmap-legend" key={name}>
									<h3>
										{name} ανά {hours} ώρες
									</h3>
									<ul>
										{levels.map((level, i) => (
											<li key={level}>
												<i style={{ background: rgb(colors[i]) }} />
												<span>
													{i === levels.length - 1 ? `${level}+` : `${level}–${levels[i + 1]}`}{" "}
													{unit}
												</span>
											</li>
										))}
									</ul>
								</div>
							))}
						{!chosen && variable !== "gust" && variable !== "jet" && (
							<div className="pmap-legend">
								<h3>
									Ένταση ανέμου στα{" "}
									{t850
										? "850 hPa"
										: z500
											? "500 hPa"
											: zero
												? "700 hPa"
												: dust
													? "850 hPa"
													: "10 m"}
								</h3>
								<ul>
									{(variable === "msl" || rain || variable === "waves"
										? WIND_STOPS
										: UPPER_WIND_STOPS
									).map(([speed, color], index, stops) => {
										const next = stops[index + 1]?.[0];

										return (
											<li key={speed}>
												<i style={{ background: rgb(color) }} />
												<span>
													{next === undefined ? `${speed}+` : `${speed}–${next}`} m/s
													<small>
														{" "}
														·{" "}
														{next === undefined
															? `${Math.round(speed * 3.6)}+`
															: `${Math.round(speed * 3.6)}–${Math.round(next * 3.6)}`}{" "}
														km/h
													</small>
												</span>
											</li>
										);
									})}
								</ul>
								<p className="tool-muted">
									Όσο πιο γρήγορα κινείται ένα βέλος και όσο πιο έντονο είναι το χρώμα του, τόσο
									ισχυρότερος ο άνεμος.
								</p>
							</div>
						)}

						{!rain && !dust && !own && !chosen && (
							<div className="pmap-legend">
								<h3>
									{t850
										? "Θερμοκρασία στα 850 hPa"
										: zero
											? "Ύψος της ισόθερμης 0 °C"
											: z500
												? "Ύψος της στάθμης των 500 hPa"
												: "Πίεση στη στάθμη της θάλασσας"}
								</h3>
								<div
									className="pmap-bar-colors"
									style={{
										background: `linear-gradient(90deg, ${(zero
											? [0, 6, 12, 18, 24, 30, 36, 42, 48]
											: z500
												? [500, 516, 532, 552, 564, 576, 592]
												: t850
													? [-30, -22, -14, -6, -2, 2, 6, 14, 22, 30]
													: [910, 940, 975, 1013, 1035, 1055, 1075]
										)
											.map((p) =>
												rgb(
													zero
														? temperatureColor((p - 24) * 1.2)
														: z500
															? temperatureColor((p - 552) * 0.7)
															: (t850 ? temperatureColor : pressureColor)(p),
												),
											)
											.join(",")})`,
									}}
								/>
								<div className="pmap-bar-scale">
									<span>{zero ? "0 m" : t850 ? "−30" : z500 ? 500 : 910}</span>
									<span>{zero ? "2400 m" : t850 ? 0 : z500 ? 552 : 1013}</span>
									<span>{zero ? "4800 m" : t850 ? "30 °C" : z500 ? "592 dam" : "1075 hPa"}</span>
								</div>
								<p className="tool-muted">
									{zero
										? "Όσο χαμηλότερα η ισόθερμη 0 °C, τόσο ψυχρότερη η ατμόσφαιρα. Το χιόνι φτάνει συνήθως μερικές εκατοντάδες μέτρα κάτω από αυτήν. Οι γραμμές είναι σε εκατοντάδες μέτρα."
										: z500
											? "Τα αυλάκια (κοιλάδες του ανάγλυφου) φέρνουν ψυχρό αέρα προς τα νότια, ενώ οι κορυφογραμμές (ράχες) θερμότερο και σταθερότερο καιρό."
											: t850
												? "Οι ψυχρές εισβολές φαίνονται ως μπλε κοιλάδες και οι θερμές ως κόκκινοι λόφοι. Οι αριθμοί στις γραμμές είναι η θερμοκρασία σε °C."
												: "Οι χαμηλές είναι βαθουλώματα και οι υψηλές λόφοι: όσο χαμηλότερη η πίεση, τόσο βαθύτερο το βαθούλωμα. Οι αριθμοί πάνω στις γραμμές είναι η πίεση σε hPa."}
								</p>
								{!zero && (
									<p className="pmap-marks">
										<span style={{ color: HIGH_COLOR }}>
											<b>{"H"}</b> {"υψηλή πίεση"}
										</span>
										<span style={{ color: LOW_COLOR }}>
											<b>{"L"}</b> {"χαμηλή πίεση"}
										</span>
									</p>
								)}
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
