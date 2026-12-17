import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { BagIcon } from './Icons';

interface HeaderProps {
  route: 'store' | 'proof';
  bagCount: number;
  bagPulseKey: number;
  bagButtonRef?: React.RefObject<HTMLButtonElement | null>;
  onNavigate: (path: '/' | '/proof') => void;
  onOpenBag: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  route,
  bagCount,
  bagPulseKey,
  bagButtonRef,
  onNavigate,
  onOpenBag,
}) => {
  const prefersReducedMotion = useReducedMotion();

  return (
    <header className="site-header">
      <div className="header-inner">
        <a
          href="/"
          className="wordmark"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('/');
          }}
        >
          <picture>
            <source srcSet="/images/roylux-logo-dark.webp" type="image/webp" />
            <img
              src="/images/roylux-logo-dark.png"
              alt="RoyLux"
              width={436}
              height={210}
              className="header-logo"
            />
          </picture>
        </a>

        <nav className="header-nav" aria-label="Primary">
          <a
            href="/#collection"
            className="nav-link nav-link-collection"
            aria-current={route === 'store' ? 'page' : undefined}
            onClick={(e) => {
              e.preventDefault();
              if (route !== 'store') {
                onNavigate('/');
              } else {
                document.getElementById('collection')?.scrollIntoView({ behavior: 'smooth' });
              }
            }}
          >
            Collection
          </a>

          <a
            href="/proof"
            className="nav-link nav-link-proof"
            aria-current={route === 'proof' ? 'page' : undefined}
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/proof');
            }}
          >
            Test duplicate protection
          </a>
        </nav>

        <button
          ref={bagButtonRef}
          type="button"
          className="bag-trigger"
          onClick={onOpenBag}
          aria-label={`Open bag with ${bagCount} ${bagCount === 1 ? 'item' : 'items'}`}
        >
          <BagIcon size={17} />
          <span>Bag</span>
          <motion.span
            key={bagPulseKey}
            className="bag-count-pill"
            initial={prefersReducedMotion ? false : { scale: 1.28 }}
            animate={{ scale: 1 }}
            transition={
              prefersReducedMotion
                ? { duration: 0 }
                : { type: 'spring', stiffness: 420, damping: 22 }
            }
          >
            {bagCount}
          </motion.span>
        </button>
      </div>
    </header>
  );
};
