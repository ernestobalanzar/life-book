import { motion } from 'framer-motion';
import { GARDEN_CONFIG } from '../../config/garden';
import { theme, commonStyles } from '../../config/styles';
import { fadeIn, slideUp } from '../../config/animations';

interface GardenWelcomeProps {
  loaded: number;
  total: number;
  onBegin: () => void;
}

const GardenWelcome: React.FC<GardenWelcomeProps> = ({ loaded, total, onBegin }) => {
  const { welcome } = GARDEN_CONFIG;
  const ready = total > 0 && loaded >= total;

  return (
    <motion.div
      {...fadeIn}
      transition={{ duration: 1 }}
      style={{
        ...commonStyles.fullScreen,
        ...commonStyles.centerFlex,
        position: 'fixed',
        inset: 0,
        zIndex: 20,
        color: theme.colors.text.primary,
        textAlign: 'center',
        padding: '2rem 1rem',
        background: 'radial-gradient(ellipse at center, rgba(10,5,25,0.35) 0%, rgba(3,2,10,0.85) 75%)',
      }}
    >
      <motion.div {...slideUp} transition={{ delay: 0.3, duration: 0.8 }}>
        <div style={{ fontSize: '3.5rem', marginBottom: '1rem' }}>🌸</div>
        <h1
          style={{
            fontSize: 'clamp(2rem, 5vw, 3.5rem)',
            fontFamily: theme.fonts.serif,
            fontWeight: 'normal',
            marginBottom: '0.5rem',
            background: theme.gradients.text,
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
            backgroundClip: 'text',
          }}
        >
          {welcome.title}
        </h1>
        <p
          style={{
            fontSize: 'clamp(1.2rem, 3vw, 1.8rem)',
            fontFamily: theme.fonts.serif,
            fontStyle: 'italic',
            color: theme.colors.accent.primary,
            marginBottom: '2rem',
          }}
        >
          {welcome.subtitle}
        </p>
        <p
          style={{
            fontSize: 'clamp(1rem, 2vw, 1.2rem)',
            color: '#c8c0d8',
            maxWidth: '500px',
            lineHeight: 1.6,
            margin: '0 auto 3rem auto',
          }}
        >
          {welcome.dedication}
        </p>
      </motion.div>

      <motion.button
        {...slideUp}
        transition={{ delay: 0.8, duration: 0.6 }}
        whileHover={ready ? { scale: 1.05, boxShadow: '0 0 30px rgba(212, 165, 165, 0.5)' } : undefined}
        whileTap={ready ? { scale: 0.98 } : undefined}
        onClick={ready ? onBegin : undefined}
        disabled={!ready}
        style={{
          ...commonStyles.buttonBase,
          padding: '1rem 3rem',
          fontSize: '1.3rem',
          background: theme.gradients.accent,
          borderRadius: '50px',
          color: theme.colors.background.primary,
          display: 'flex',
          alignItems: 'center',
          gap: '0.5rem',
          boxShadow: '0 4px 20px rgba(212, 165, 165, 0.3)',
          opacity: ready ? 1 : 0.55,
          cursor: ready ? 'pointer' : 'wait',
        }}
      >
        {ready ? (
          <>
            <span style={{ fontSize: '1.4rem' }}>▶</span>
            Enter the garden
          </>
        ) : (
          'Gathering flowers…'
        )}
      </motion.button>

      <motion.p
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1.2 }}
        style={{ marginTop: '2rem', fontSize: '0.9rem', color: '#8a80a0' }}
      >
        {ready ? `${total} flowers are waiting for you.` : `${loaded} / ${total || '…'}`}
      </motion.p>
    </motion.div>
  );
};

export default GardenWelcome;
