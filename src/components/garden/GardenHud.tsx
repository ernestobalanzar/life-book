import { AnimatePresence, motion } from 'framer-motion';
import { GARDEN_CONFIG, gardenFlowers } from '../../config/garden';
import { theme, commonStyles } from '../../config/styles';

interface GardenHudProps {
  activeIndex: number | null;
  ended: boolean;
  playing: boolean;
  progressBar: React.RefObject<HTMLDivElement | null>;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onReplay: () => void;
}

const glass: React.CSSProperties = {
  background: 'rgba(20, 12, 40, 0.55)',
  backdropFilter: 'blur(10px)',
  WebkitBackdropFilter: 'blur(10px)',
  border: '1px solid rgba(212, 165, 165, 0.25)',
};

const GardenHud: React.FC<GardenHudProps> = ({
  activeIndex,
  ended,
  playing,
  progressBar,
  onTogglePlay,
  onPrev,
  onNext,
  onReplay,
}) => {
  const flower = activeIndex !== null ? gardenFlowers[activeIndex] : null;

  return (
    <>
      {/* Progress */}
      <div style={{ position: 'fixed', top: 0, left: 0, right: 0, height: 3, zIndex: 10, background: 'rgba(255,255,255,0.06)' }}>
        <div
          ref={progressBar}
          style={{ height: '100%', width: 0, background: 'linear-gradient(90deg, #a259ff, #ff4f7b, #ffd23f)' }}
        />
      </div>

      {/* Caption for the flower being visited */}
      <div
        style={{
          position: 'fixed',
          left: 0,
          right: 0,
          bottom: '6.5rem',
          display: 'flex',
          justifyContent: 'center',
          padding: '0 1rem',
          zIndex: 10,
          pointerEvents: 'none',
        }}
      >
        <AnimatePresence mode="wait">
          {flower && !ended && (
            <motion.div
              key={flower.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.6 }}
              style={{ textAlign: 'center', maxWidth: 520 }}
            >
              <div style={{ fontFamily: theme.fonts.serif, color: '#f5d0c5', fontSize: '0.95rem', letterSpacing: '0.15em' }}>
                {flower.id} / {gardenFlowers.length}
              </div>
              {flower.message && (
                <div
                  style={{
                    marginTop: '0.5rem',
                    fontFamily: theme.fonts.serif,
                    fontStyle: 'italic',
                    color: '#ffffff',
                    fontSize: 'clamp(1rem, 2.5vw, 1.3rem)',
                    textShadow: '0 2px 12px rgba(0,0,0,0.8)',
                  }}
                >
                  {flower.message}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Controls */}
      {!ended && (
        <div
          style={{
            ...glass,
            position: 'fixed',
            bottom: '1.5rem',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 10,
            display: 'flex',
            gap: '0.25rem',
            padding: '0.35rem',
            borderRadius: 40,
          }}
        >
          <HudButton label="Previous flower" onClick={onPrev}>⏮</HudButton>
          <HudButton label={playing ? 'Pause' : 'Play'} onClick={onTogglePlay}>{playing ? '⏸' : '▶'}</HudButton>
          <HudButton label="Next flower" onClick={onNext}>⏭</HudButton>
        </div>
      )}

      {/* Ending */}
      <AnimatePresence>
        {ended && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 1.5, delay: 0.5 }}
            style={{
              ...commonStyles.centerFlex,
              position: 'fixed',
              inset: 0,
              zIndex: 10,
              textAlign: 'center',
              padding: '2rem 1rem',
              pointerEvents: 'none',
            }}
          >
            <h2
              style={{
                fontFamily: theme.fonts.serif,
                fontWeight: 'normal',
                fontSize: 'clamp(1.8rem, 5vw, 3rem)',
                margin: 0,
                background: theme.gradients.text,
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                backgroundClip: 'text',
                filter: 'drop-shadow(0 2px 14px rgba(0,0,0,0.9))',
              }}
            >
              {GARDEN_CONFIG.end.title}
            </h2>
            <p
              style={{
                fontFamily: theme.fonts.serif,
                fontStyle: 'italic',
                color: '#f5d0c5',
                fontSize: 'clamp(1.1rem, 3vw, 1.6rem)',
                textShadow: '0 2px 12px rgba(0,0,0,0.9)',
                margin: '0.75rem 0 2rem',
              }}
            >
              {GARDEN_CONFIG.end.subtitle}
            </p>
            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.98 }}
              onClick={onReplay}
              style={{
                ...commonStyles.buttonBase,
                ...glass,
                pointerEvents: 'auto',
                padding: '0.8rem 2rem',
                borderRadius: 40,
                color: '#f5d0c5',
                fontSize: '1.05rem',
              }}
            >
              ↺ {GARDEN_CONFIG.end.replayButton}
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};

interface HudButtonProps {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}

const HudButton: React.FC<HudButtonProps> = ({ label, onClick, children }) => (
  <motion.button
    aria-label={label}
    title={label}
    whileHover={{ scale: 1.1 }}
    whileTap={{ scale: 0.92 }}
    onClick={onClick}
    style={{
      ...commonStyles.buttonBase,
      width: 44,
      height: 44,
      borderRadius: '50%',
      background: 'transparent',
      color: '#f5d0c5',
      fontSize: '1.1rem',
    }}
  >
    {children}
  </motion.button>
);

export default GardenHud;
