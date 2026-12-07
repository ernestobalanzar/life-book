import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import GardenScene, { type JourneyStatus } from '../components/garden/GardenScene';
import GardenWelcome from '../components/garden/GardenWelcome';
import GardenHud from '../components/garden/GardenHud';
import { loadFlowerTextures, type FlowerTexture } from '../components/garden/textures';
import { timelineForStation, type Journey } from '../components/garden/journey';
import { GARDEN_CONFIG, constellationFlowers, gardenFlowers } from '../config/garden';
import { useAudio } from '../hooks';

const isSmallScreen = () => Math.min(window.innerWidth, window.innerHeight) < 700;

const GardenPage: React.FC = () => {
  const [flowers, setFlowers] = useState<(FlowerTexture | null)[]>([]);
  const [constellations, setConstellations] = useState<(FlowerTexture | null)[]>([]);
  const [loaded, setLoaded] = useState(0);
  const [started, setStarted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [status, setStatus] = useState<JourneyStatus>({ activeIndex: null, ended: false });
  const [contextLost, setContextLost] = useState(false);

  const journey = useRef<Journey>({ s: 0, p: 0, playing: false });
  const progressBar = useRef<HTMLDivElement>(null);
  const count = gardenFlowers.length;
  const [lite] = useState(isSmallScreen);

  useAudio(GARDEN_CONFIG.musicPath, !started || !playing);

  // This year's flowers first; last year's load afterwards at low resolution
  useEffect(() => {
    let cancelled = false;
    const loadedTextures: FlowerTexture[] = [];

    (async () => {
      const main = await loadFlowerTextures(
        gardenFlowers.map((f) => f.src),
        lite ? 768 : 1024,
        (n) => !cancelled && setLoaded(n),
      );
      loadedTextures.push(...main.filter((t): t is FlowerTexture => t !== null));
      if (cancelled) return;
      setFlowers(main);

      const old = await loadFlowerTextures(constellationFlowers, 320);
      loadedTextures.push(...old.filter((t): t is FlowerTexture => t !== null));
      if (!cancelled) setConstellations(old);
    })();

    return () => {
      cancelled = true;
      loadedTextures.forEach((t) => t.texture.dispose());
    };
  }, [lite]);

  const onContextLost = useCallback(() => setContextLost(true), []);

  const setPlayingBoth = useCallback((value: boolean) => {
    journey.current.playing = value;
    setPlaying(value);
  }, []);

  const begin = () => {
    setStarted(true);
    setPlayingBoth(true);
  };

  const goToStation = useCallback(
    (station: number) => {
      journey.current.s = timelineForStation(Math.max(0, Math.min(count + 1, station)), count);
    },
    [count],
  );

  const next = useCallback(() => goToStation(Math.round(journey.current.p) + 1), [goToStation]);
  const prev = useCallback(() => goToStation(Math.round(journey.current.p) - 1), [goToStation]);
  const togglePlay = useCallback(() => setPlayingBoth(!journey.current.playing), [setPlayingBoth]);

  const replay = () => {
    journey.current.s = 0;
    setPlayingBoth(true);
  };

  useEffect(() => {
    if (!started) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === ' ') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowRight') next();
      else if (e.key === 'ArrowLeft') prev();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [started, togglePlay, next, prev]);

  return (
    <div style={{ fontFamily: 'system-ui, sans-serif', minHeight: '100vh', width: '100%', background: '#03020a' }}>
      <GardenScene
        journey={journey}
        count={count}
        flowers={flowers}
        constellations={constellations}
        progressBar={progressBar}
        onStatus={setStatus}
        lite={lite}
        started={started}
        onContextLost={onContextLost}
      />

      {/* Back to Website Button */}
      <Link to="/" style={{ textDecoration: 'none' }}>
        <motion.div
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.5 }}
          whileHover={{ scale: 1.05, x: 5 }}
          style={{
            position: 'fixed',
            top: '1.5rem',
            left: '1.5rem',
            zIndex: 100,
            padding: '0.6rem 1.2rem',
            background: 'rgba(26, 26, 46, 0.6)',
            backdropFilter: 'blur(10px)',
            border: '1px solid rgba(212, 165, 165, 0.3)',
            borderRadius: '30px',
            color: '#f5d0c5',
            fontSize: '0.9rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            cursor: 'pointer',
          }}
        >
          <span>←</span>
          <span>Back to Website</span>
        </motion.div>
      </Link>

      {contextLost && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 200,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '1.5rem',
            padding: '2rem 1rem',
            textAlign: 'center',
            color: '#f5d0c5',
            fontFamily: 'Georgia, serif',
            background: 'rgba(3, 2, 10, 0.92)',
          }}
        >
          <div style={{ fontSize: '1.2rem', maxWidth: 420, lineHeight: 1.6 }}>
            The garden needed a moment to catch its breath.
          </div>
          <button
            onClick={() => window.location.reload()}
            style={{
              padding: '0.8rem 2rem',
              borderRadius: 40,
              border: '1px solid rgba(212, 165, 165, 0.4)',
              background: 'rgba(26, 26, 46, 0.8)',
              color: '#f5d0c5',
              fontSize: '1.05rem',
              fontFamily: 'Georgia, serif',
              cursor: 'pointer',
            }}
          >
            ↺ Open the garden again
          </button>
        </div>
      )}

      <AnimatePresence>
        {!started && <GardenWelcome key="welcome" loaded={loaded} total={count} onBegin={begin} />}
      </AnimatePresence>

      {started && (
        <GardenHud
          activeIndex={status.activeIndex}
          ended={status.ended}
          playing={playing}
          progressBar={progressBar}
          onTogglePlay={togglePlay}
          onPrev={prev}
          onNext={next}
          onReplay={replay}
        />
      )}
    </div>
  );
};

export default GardenPage;
