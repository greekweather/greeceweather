"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { formatFrame, rgb, topoArcs } from "@/lib/pressure-grid";
import {
	type Chances,
	type Column,
	DEM_TILES,
	DEM_ZOOM,
	demFromTiles,
	KIND_COLOR,
	KIND_LABEL,
	type Kind,
	type SnowMapData,
} from "@/lib/snow-map";
import { LAYER_RAMPS, type Layer, type Lines, SnowScene } from "@/lib/snow-map-render";

const REFRESH_MS = 30 * 60 * 1000;
const SECONDS_PER_FRAME = 1.3;

function positionOf(times: number[], unix: number): number {
	if (times.length === 0 || unix <= times[0]) return 0;

	for (let i = 1; i < times.length; i += 1) {
		if (unix <= times[i]) return i - 1 + (unix - times[i - 1]) / (times[i] - times[i - 1]);
	}

	return times.length - 1;
}

// the terrain: nine small map tiles, read pixel by pixel into heights
async function loadTerrain() {
	const tiles = new Map<string, { width: number; height: number; data: Uint8ClampedArray }>();
	const jobs: Promise<void>[] = [];

	for (let x = DEM_TILES.x[0]; x <= DEM_TILES.x[1]; x += 1) {
		for (let y = DEM_TILES.y[0]; y <= DEM_TILES.y[1]; y += 1) {
			jobs.push(
				fetch(`/api/weather/dem/${DEM_ZOOM}/${x}/${y}`)
					.then((response) => (response.ok ? response.blob() : null))
					.then(async (blob) => {
						if (!blob) return;

						const bitmap = await createImageBitmap(blob);
						const canvas = document.createElement("canvas");

						canvas.width = bitmap.width;
						canvas.height = bitmap.height;

						const context = canvas.getContext("2d", { willReadFrequently: true });

						if (!context) return;

						context.drawImage(bitmap, 0, 0);

						const image = context.getImageData(0, 0, bitmap.width, bitmap.height);

						tiles.set(`${x}/${y}`, { width: image.width, height: image.height, data: image.data });
					})
					.catch(() => {}),
			);
		}
	}

	await Promise.all(jobs);

	return demFromTiles(tiles, 0.1);
}

const levelText = (meters: number) =>
	meters <= -100
		? "κάτω από τη στάθμη της θάλασσας"
		: `${Math.max(0, Math.round(meters / 50) * 50)} m`;

type Reading = { lat: number; lon: number; z: number; column: Column; chances: Chances };

const LAYERS: [Layer, string][] = [
	["type", "Είδος υετού"],
	["snow", "Πιθανότητα χιονιού"],
	["settle", "Πιθανότητα χιονοστρώσης"],
];

export function SnowMapGreece() {
	const sceneRef = useRef<SnowScene | null>(null);

	if (!sceneRef.current) sceneRef.current = new SnowScene();

	const scene = sceneRef.current;
	const wrapRef = useRef<HTMLDivElement>(null);
	const baseRef = useRef<HTMLCanvasElement>(null);
	const overlayRef = useRef<HTMLCanvasElement>(null);
	const dirty = useRef(true);
	const playingRef = useRef(false);
	const pointers = useRef(new Map<number, { x: number; y: number }>());
	const moved = useRef(0);
	const loadedAt = useRef(0);

	const [data, setData] = useState<SnowMapData | null>(null);
	const [error, setError] = useState("");
	const [position, setPosition] = useState(0);
	const [playing, setPlaying] = useState(false);
	const [layer, setLayer] = useState<Layer>("type");
	const [lines, setLines] = useState<Lines>({
		snow: true,
		rain: false,
		settle: true,
		borders: true,
		places: true,
	});
	const [exaggeration, setExaggeration] = useState(10);
	const [reading, setReading] = useState<Reading | null>(null);

	const redraw = useCallback(() => {
		dirty.current = true;
	}, []);

	// ---- the data ----------------------------------------------------------------------------
	const load = useCallback(
		async (first: boolean) => {
			try {
				const response = await fetch("/api/weather/greece-snow");

				if (!response.ok) throw new Error(String(response.status));

				const next = (await response.json()) as SnowMapData;
				const keep = first ? null : scene.time;

				scene.setData(next);
				scene.t = positionOf(next.times, keep ?? Date.now() / 1000);
				loadedAt.current = Date.now();
				setData(next);
				setError("");
				setPosition(scene.t);
				redraw();
			} catch {
				if (first) setError("Δεν ήταν δυνατή η φόρτωση των δεδομένων. Δοκίμασε ξανά σε λίγο.");
			}
		},
		[scene, redraw],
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

		loadTerrain()
			.then((dem) => {
				if (cancelled || !dem) return;

				scene.setDem(dem);
				redraw();
			})
			.catch(() => {});

		fetch("/api/weather/borders?detail=50")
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
	}, [scene, redraw]);

	// ---- size, theme, drawing ------------------------------------------------------------------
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
				Math.min(720, Math.max(400, width < 700 ? width * 1.1 : width * 0.66)),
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

			if (dirty.current && (!playingRef.current || now - lastBase > 110)) {
				scene.drawBase(baseCtx);
				scene.drawOverlay(overlayCtx);
				lastBase = now;
				dirty.current = false;
			}

			if (now - lastUi > 250) {
				lastUi = now;
				setPosition(scene.t);

				if (scene.selected) {
					const next = scene.readout(scene.selected.lat, scene.selected.lon);

					setReading(next);
				}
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
		scene.layer = layer;
		redraw();
	}, [layer, scene, redraw]);

	useEffect(() => {
		scene.setLines(lines);
		redraw();
	}, [lines, scene, redraw]);

	useEffect(() => {
		scene.setExaggeration(exaggeration);
		redraw();
	}, [exaggeration, scene, redraw]);

	// ---- touching the map -----------------------------------------------------------------------
	const onPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
		event.currentTarget.setPointerCapture(event.pointerId);
		pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
		moved.current = 0;
	};

	const onPointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
		const map = pointers.current;
		const before = map.get(event.pointerId);

		if (!before) return;

		const after = { x: event.clientX, y: event.clientY };

		moved.current += Math.hypot(after.x - before.x, after.y - before.y);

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
		const wasSingle = pointers.current.size === 1;

		pointers.current.delete(event.pointerId);

		// a touch or a click that did not drag: choose the point under it
		if (event.type === "pointerup" && wasSingle && moved.current < 6) {
			const rect = event.currentTarget.getBoundingClientRect();
			const picked = scene.pick(event.clientX - rect.left, event.clientY - rect.top);

			if (picked) {
				scene.selected = picked;
				setReading(scene.readout(picked.lat, picked.lon));
				redraw();
			}
		}
	};

	const frames = data?.times.length ?? 0;
	const clock = data ? formatFrame(scene.time) : "";
	const hoursAhead = data ? Math.max(0, Math.round((scene.time - Date.now() / 1000) / 3600)) : 0;

	return (
		<div className="pmap">
			<div className="pmap-stage" ref={wrapRef}>
				<canvas ref={baseRef} className="pmap-canvas" />
				<canvas
					ref={overlayRef}
					className="pmap-canvas pmap-top"
					role="img"
					aria-label="Τρισδιάστατος χάρτης της Ελλάδας με το είδος υετού και τις πιθανότητες χιονιού: σύρε για να γυρίσεις τον χάρτη, πάτα σε ένα σημείο για τις πιθανότητες εκεί"
					onPointerDown={onPointerDown}
					onPointerMove={onPointerMove}
					onPointerUp={onPointerEnd}
					onPointerCancel={onPointerEnd}
				/>

				{!data && !error && <p className="pmap-status">Φόρτωση δεδομένων…</p>}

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
							<legend>Τι δείχνει ο χάρτης</legend>
							<div className="pmap-segment pmap-segment-wrap">
								{LAYERS.map(([key, label]) => (
									<button
										key={key}
										type="button"
										className={layer === key ? "active" : ""}
										onClick={() => setLayer(key)}
										aria-pressed={layer === key}
									>
										{label}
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
								min={2}
								max={30}
								step={1}
								value={exaggeration}
								aria-label="Μεγέθυνση του ύψους των βουνών"
								onChange={(event) => setExaggeration(Number(event.target.value))}
							/>
						</fieldset>

						<fieldset className="pmap-layers">
							<legend>Γραμμές και στοιχεία</legend>
							{(
								[
									["snow", "Όριο χιονιού (πάνω από αυτό: χιόνι)"],
									["settle", "Αρχή χιονοστρώσης"],
									["rain", "Όριο βροχής (κάτω από αυτό: βροχή)"],
									["borders", "Ακτές και σύνορα"],
									["places", "Πόλεις και βουνά"],
								] as const
							).map(([key, label]) => (
								<label key={key}>
									<input
										type="checkbox"
										checked={lines[key]}
										onChange={(event) => setLines({ ...lines, [key]: event.target.checked })}
									/>
									<span>{label}</span>
								</label>
							))}
						</fieldset>
					</div>

					{reading ? (
						<div className="pmap-summary smap-reading" aria-live="polite">
							<h3>
								Σημείο {reading.lat.toFixed(1).replace(".", ",")}°Β{" "}
								{reading.lon.toFixed(1).replace(".", ",")}°Α · υψόμετρο εδάφους{" "}
								{Math.round(reading.z)} m · {clock}
							</h3>

							<ul className="tool-chances">
								{(["snow", "sleet", "rain", "freezing", "pellets"] as Kind[])
									.map((kind) => ({ kind, value: reading.chances[kind] }))
									.filter((item) => Math.round(item.value * 20) > 0)
									.sort((a, b) => b.value - a.value)
									.map((item) => (
										<li key={item.kind} className={item.kind}>
											<span>{KIND_LABEL[item.kind]}</span>
											<span>{Math.round(item.value * 20) * 5}%</span>
											<span className="bar">
												<i
													style={{
														width: `${Math.round(item.value * 100)}%`,
														background: rgb(KIND_COLOR[item.kind]),
													}}
												/>
											</span>
										</li>
									))}
							</ul>

							<Link
								className="button"
								href={`/tools/snow-level?lat=${reading.lat.toFixed(2)}&lon=${reading.lon.toFixed(2)}&time=${Math.round(scene.time)}`}
							>
								Ηχητικό στον υπολογιστή χιονιού
							</Link>

							<p className="smap-facts">
								<span>
									Πιθανότητα να στρώσει:{" "}
									<strong>{Math.round(reading.chances.settle * 20) * 5}%</strong>
								</span>
								<span>
									Θερμοκρασία αέρα εδώ:{" "}
									<strong>
										{reading.chances.temperature.toFixed(1).replace(".", ",").replace("-", "−")} °C
									</strong>
								</span>
								<span>
									Χιόνι πάνω από <strong>{levelText(reading.column.snow)}</strong>
								</span>
								<span>
									Βροχή κάτω από <strong>{levelText(reading.column.rain)}</strong>
								</span>
								<span>
									Χιονοστρώση από <strong>{levelText(reading.column.acc)}</strong>
								</span>
							</p>
						</div>
					) : (
						<p className="tool-muted">
							Πάτα σε ένα σημείο του χάρτη για να δεις τις πιθανότητες εκεί.
						</p>
					)}

					<div className="pmap-legends">
						{layer === "type" ? (
							<div className="pmap-legend">
								<h3>Είδος και ένταση υετού</h3>
								{(["snow", "sleet", "rain", "freezing", "pellets"] as Kind[]).map((kind) => (
									<div key={kind}>
										<span>{KIND_LABEL[kind]}</span>
										<div
											className="pmap-bar-colors"
											style={{
												background: `linear-gradient(90deg, #d6dcd0, ${rgb(KIND_COLOR[kind])})`,
											}}
										/>
									</div>
								))}
								<div className="pmap-bar-scale">
									<span>καθόλου</span>
									<span>2 mm/h</span>
									<span>8+ mm/h</span>
								</div>
							</div>
						) : (
							<div className="pmap-legend">
								<h3>{layer === "snow" ? "Πιθανότητα χιονιού" : "Πιθανότητα χιονοστρώσης"}</h3>
								<div
									className="pmap-bar-colors"
									style={{
										background: `linear-gradient(90deg, ${LAYER_RAMPS[layer].map(([, color]) => rgb(color)).join(",")})`,
									}}
								/>
								<div className="pmap-bar-scale">
									<span>0%</span>
									<span>50%</span>
									<span>100%</span>
								</div>
								<p className="tool-muted">
									{layer === "snow"
										? "Η πιθανότητα να πέφτει χιόνι (όχι χιονόνερο ή βροχή) στο υψόμετρο του εδάφους."
										: "Η πιθανότητα να στρώνει το χιόνι. Πέφτει γρήγορα όταν ο αέρας είναι πάνω από 0 έως 1 °C."}
								</p>
							</div>
						)}

						<div className="pmap-legend">
							<h3>Γραμμές</h3>
							<ul>
								<li>
									<i className="smap-line snow" />
									<span>Όριο χιονιού: πάνω από αυτό είναι το πιθανότερο χιόνι</span>
								</li>
								<li>
									<i className="smap-line settle" />
									<span>Αρχή χιονοστρώσης</span>
								</li>
								<li>
									<i className="smap-line rain" />
									<span>Όριο βροχής: ανάμεσα στις δύο γραμμές είναι χιονόνερο</span>
								</li>
							</ul>
						</div>
					</div>

					<p className="pmap-source">
						Δεδομένα:{" "}
						<a href="https://open-meteo.com/" rel="noopener noreferrer" target="_blank">
							Open-Meteo.com
						</a>{" "}
						(μοντέλο ECMWF IFS 0,25°, άδεια CC BY 4.0), υπολογισμός από το εργαλείο «Ύψος
						χιονόπτωσης», ανανέωση κάθε 6 ώρες. Ανάγλυφο: Terrain Tiles (Mapzen, SRTM και άλλες
						πηγές). Ακτές και σύνορα: Natural Earth. Τελευταία φόρτωση δεδομένων:{" "}
						{formatFrame(new Date(data.updated).getTime() / 1000)}.
					</p>
				</>
			)}
		</div>
	);
}
