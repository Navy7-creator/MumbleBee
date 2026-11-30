import React, { useEffect, useRef } from 'react';
import { animate, spring, svg } from 'animejs';

export function MumbleBeeMascot({ mood = 'idle', className = '' }) {
  const beeRef = useRef(null);
  const pathRef = useRef(null);

  useEffect(() => {
    if (!beeRef.current || !pathRef.current) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const flight = animate(beeRef.current, {
      ...svg.createMotionPath(pathRef.current),
      duration: 7000,
      ease: 'linear',
      loop: true,
    });
    const movement = animate(beeRef.current, {
      scale: mood === 'speaking' ? [1, 1.16] : [1, 1.04],
      rotate: mood === 'playful' ? [-8, 8] : [0, 0],
      duration: mood === 'speaking' ? 360 : 1600,
      ease: spring({ stiffness: 110, damping: 12 }),
      alternate: true,
      loop: true,
    });

    return () => {
      flight.pause();
      movement.pause();
    };
  }, [mood]);

  return (
    <span className={`relative inline-flex h-20 w-24 items-center justify-center ${className}`} aria-hidden="true">
      <svg className="absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 96 72">
        <path
          ref={pathRef}
          d="M12 38 C18 10 54 8 70 27 C88 49 58 67 34 55 C18 47 28 24 48 22"
          fill="none"
        />
      </svg>
      <span ref={beeRef} className="absolute left-0 top-0 text-4xl drop-shadow-sm">
        🐝
      </span>
    </span>
  );
}
